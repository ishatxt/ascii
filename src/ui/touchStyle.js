// Touch-controls stylesheet, injected from JS (style.css stays foundation-only). Matches the HUD:
// JetBrains Mono, thin light lines, ember accents; the stick is an ASCII ring of glyphs around an
// '@' knob and every button wears HUD-style corner brackets.
// The controls are drawn ON the game, not over it (ADR-097): no filled panels, faint outlines and
// glyphs at rest (the fight shows through them), full strength only under a thumb.

const LINE = 'rgba(207, 214, 230, 0.30)';
const CORNER = 'rgba(207, 214, 230, 0.55)';
const EMBER = '#ff8a3d';
// four L-shaped corner brackets drawn with gradients (crisp 1px lines, no box-drawing font needed)
const corners = (c, s) =>
  [
    `linear-gradient(${c},${c}) top left / ${s}px 1px no-repeat`,
    `linear-gradient(${c},${c}) top left / 1px ${s}px no-repeat`,
    `linear-gradient(${c},${c}) top right / ${s}px 1px no-repeat`,
    `linear-gradient(${c},${c}) top right / 1px ${s}px no-repeat`,
    `linear-gradient(${c},${c}) bottom left / ${s}px 1px no-repeat`,
    `linear-gradient(${c},${c}) bottom left / 1px ${s}px no-repeat`,
    `linear-gradient(${c},${c}) bottom right / ${s}px 1px no-repeat`,
    `linear-gradient(${c},${c}) bottom right / 1px ${s}px no-repeat`,
  ].join(',');

const CSS = `
html.avadra-touch, html.avadra-touch body {
  touch-action: none;
  overscroll-behavior: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
/* phones render at DPR 1 on LOW: upscale the ASCII frame with crisp pixels, not a blur */
html.avadra-touch #game { cursor: default; image-rendering: pixelated; }
.tc-root {
  --tc-ink: #cfd6e6;
  --tc-dim: #7d879c;
  --tc-ember: ${EMBER};
  --tc-gold: #d8b86a;
  --tc-mono: 'JetBrains Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace;
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
  font-family: var(--tc-mono);
  color: var(--tc-ink);
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  transition: opacity 0.35s ease;
}
.tc-root.off { opacity: 0; visibility: hidden; transition: opacity 0.35s ease, visibility 0s linear 0.35s; }
.tc-root.off * { pointer-events: none !important; }
/* paused: the controls show through the pause screen, inert (PAD POSITION / PAD SIZE are seen) */
.tc-root.off.peek { opacity: 0.85; visibility: visible; z-index: 40; transition: opacity 0.2s ease; }
.tc-root.off.peek .tc-stick, .tc-root.off.peek .tc-pause, .tc-root.off.peek .tc-lock { opacity: 0; }
/* model viewer hides every HUD layer; the touch layer too */
#ui.lab-mv > .tc-root { opacity: 0 !important; }

/* ---------- stick: capture zone (left thumb) + ASCII ring ---------- */
.tc-zone {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 42%;
  height: 74%;
  pointer-events: auto;
  touch-action: none;
}
.tc-stick {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  opacity: 0.4;
  transition: opacity 0.25s ease;
  will-change: transform;
}
.tc-stick.on { opacity: 0.9; transition: opacity 0.05s; }
.tc-disc {
  position: absolute;
  left: -64px;
  top: -64px;
  width: 128px;
  height: 128px;
  border-radius: 50%;
  background: none;
}
.tc-ring > span {
  position: absolute;
  width: 14px;
  height: 16px;
  margin: -8px 0 0 -7px;
  text-align: center;
  font-size: 14px;
  font-weight: 700;
  line-height: 16px;
  color: rgba(207, 214, 230, 0.7);
  text-shadow: 0 0 2px #000, 0 1px 2px #000;
}
.tc-ring > span.c { color: rgba(232, 236, 245, 0.9); font-size: 11px; font-weight: 700; }
.tc-ring > span.l1 { color: ${EMBER}; text-shadow: 0 0 6px rgba(255, 138, 61, 0.8), 0 1px 2px #000; }
.tc-ring > span.l2 { color: #ffd2a4; text-shadow: 0 0 8px rgba(255, 138, 61, 1), 0 1px 2px #000; }
.tc-stick.sprint .tc-ring > span.l1, .tc-stick.sprint .tc-ring > span.l2 {
  color: var(--tc-gold);
  text-shadow: 0 0 8px rgba(216, 184, 106, 0.95), 0 1px 2px #000;
}
.tc-centre {
  position: absolute;
  left: -5px;
  top: -8px;
  width: 10px;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  color: rgba(207, 214, 230, 0.35);
}
.tc-knob {
  position: absolute;
  left: -19px;
  top: -19px;
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 700;
  color: #f2e7d2;
  background: rgba(6, 9, 14, 0.12);
  border: 1px solid rgba(207, 214, 230, 0.2);
  text-shadow: 0 0 8px rgba(255, 138, 61, 0.55);
  will-change: transform;
}
.tc-knob::before {
  content: '';
  position: absolute;
  inset: -4px;
  background: ${corners(CORNER, 7)};
}
.tc-stick.on .tc-knob { border-color: rgba(255, 138, 61, 0.6); }
.tc-stick.sprint .tc-knob { color: #fff3c9; border-color: rgba(216, 184, 106, 0.8); text-shadow: 0 0 10px rgba(216, 184, 106, 0.9); }
.tc-tag {
  position: absolute;
  left: -40px;
  top: 78px;
  width: 80px;
  text-align: center;
  font-size: 9px;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
  color: var(--tc-dim);
  text-shadow: 0 1px 2px #000;
}
.tc-stick.sprint .tc-tag { color: var(--tc-gold); }
.tc-stick:not(.sprint) .tc-tag { display: none; }

/* ---------- buttons (right thumb) ---------- */
.tc-btn {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 0;
  margin: 0;
  font-family: var(--tc-mono);
  color: var(--tc-ink);
  background: transparent;
  border: 1px solid rgba(207, 214, 230, 0.13);
  border-radius: 0;
  opacity: 0.62;
  pointer-events: auto;
  touch-action: none;
  -webkit-appearance: none;
  appearance: none;
  outline: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background 0.08s, border-color 0.08s, opacity 0.25s;
}
.tc-btn.on { opacity: 1; transition: background 0.05s, border-color 0.05s, opacity 0.05s; }
.tc-btn::before {
  content: '';
  position: absolute;
  inset: -4px;
  pointer-events: none;
  background: ${corners(CORNER, 8)};
}
.tc-btn .g {
  font-size: 22px;
  line-height: 1;
  color: #eef1f8;
  text-shadow: 0 0 3px #000, 0 0 7px rgba(0, 0, 0, 0.85), 0 1px 2px #000;
}
.tc-btn .t {
  font-size: 8px;
  line-height: 10px;
  letter-spacing: 0.2em;
  padding-left: 0.2em;
  color: var(--tc-dim);
  white-space: pre;
  text-shadow: 0 0 3px #000, 0 1px 2px #000;
}
.tc-btn .s { display: none; }
.tc-btn.on {
  background: rgba(255, 138, 61, 0.14);
  border-color: rgba(255, 138, 61, 0.75);
}
.tc-btn.on::before { background: ${corners(EMBER, 8)}; }
.tc-btn.on .g { color: #ffe2cc; text-shadow: 0 0 10px rgba(255, 138, 61, 0.95), 0 1px 2px #000; }
.tc-btn.on .t { color: #ffd2a4; }
.tc-btn.dim { opacity: 0.3; }
.tc-btn.lit { border-color: rgba(255, 138, 61, 0.6); }
.tc-btn.lit .g { color: ${EMBER}; text-shadow: 0 0 8px rgba(255, 138, 61, 0.8); }

/* the pad: one pointer surface under three tiles that all touch (ui/touch.js places and sizes it
   and its tiles from CONFIG.touch.pad; --tc-k is its scale) */
.tc-pad { position: absolute; pointer-events: auto; touch-action: none; }
.tc-tile { pointer-events: none; cursor: default; box-sizing: border-box; }
.tc-tile::before { inset: 3px; opacity: 0.6; }
.tc-tile.on::before { opacity: 1; }
.tc-tile .g { font-size: calc(22px * var(--tc-k, 1)); }
.tc-tile .t { font-size: calc(8px * var(--tc-k, 1)); line-height: 1.3; }
.tc-attack .g { font-size: calc(36px * var(--tc-k, 1)); }
.tc-attack .t { font-size: calc(9px * var(--tc-k, 1)); }
.tc-heavy .g { font-size: calc(30px * var(--tc-k, 1)); }
.tc-heavy .t { font-size: calc(9px * var(--tc-k, 1)); }
.tc-heavy.charge .t { color: var(--tc-gold); letter-spacing: 0.04em; padding-left: 0; }
.tc-heavy.full .t { color: #fff3c9; text-shadow: 0 0 6px rgba(216, 184, 106, 0.9); }
/* BLOCK carries the guard meter: a gauge along its foot (--tc-gd 0..1, written by ui/touch.js) */
.tc-block::after {
  content: '';
  position: absolute;
  left: 7px;
  right: 7px;
  bottom: 4px;
  height: 2px;
  background: linear-gradient(90deg, #dfe7f5, #dfe7f5) left / calc(var(--tc-gd, 1) * 100%) 100% no-repeat, rgba(207, 214, 230, 0.16);
}
.tc-block.low::after { background: linear-gradient(90deg, #ff9a5a, #ff9a5a) left / calc(var(--tc-gd, 1) * 100%) 100% no-repeat, rgba(255, 138, 61, 0.2); }
.tc-block.low { border-color: rgba(255, 138, 61, 0.55); }
.tc-block { padding-bottom: 5px; }
.tc-flask { box-sizing: border-box; }
/* top right, left of the small minimap (phones, either way up) */
.tc-lock { right: 98px; top: 6px; width: 38px; height: 38px; }
.tc-pause { right: 54px; top: 6px; width: 38px; height: 38px; }
.tc-flask .g, .tc-lock .g, .tc-pause .g { font-size: 16px; }
.tc-flask .t, .tc-lock .t { font-size: 7px; letter-spacing: 0.12em; padding-left: 0.12em; }
.tc-lock .t { display: none; }
.tc-flask .g { color: var(--tc-gold); text-shadow: 0 0 6px rgba(216, 184, 106, 0.45); }

/* tablets: the minimap is full size there */
@media (min-height: 561px) and (min-width: 561px) {
  .tc-lock { right: 142px; top: 12px; }
  .tc-pause { right: 96px; top: 12px; }
}

/* ---------- a screen held upright: the left thumb's zone is the lower left ---------- */
@media (orientation: portrait) {
  .tc-zone { width: 50%; height: 46%; }
}

/* ---------- mobile spells (selector box + CAST) and broom flight (BROOM + UP / DOWN) ---------- */
/* safe-area probe (ui/touch.js reads its computed padding; 0 without env support) */
.tc-safe {
  position: absolute;
  inset: 0;
  visibility: hidden;
  pointer-events: none;
  padding-top: env(safe-area-inset-top, 0px);
  padding-right: env(safe-area-inset-right, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  padding-left: env(safe-area-inset-left, 0px);
}
/* the spell selector box: five compact cells in a row at the bottom of the screen */
.tc-spells {
  position: absolute;
  display: flex;
  gap: 4px;
  box-sizing: border-box;
  padding: 3px;
  pointer-events: auto;
  touch-action: none;
  border: 1px solid rgba(207, 214, 230, 0.20);
  background: rgba(6, 9, 14, 0.42);
  opacity: 0.9;
  transition: opacity 0.15s ease;
}
.tc-spells.hidden { display: none; }
.tc-spells.dim { opacity: 0.45; }
.tc-spell {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin: 0;
  font-family: var(--tc-mono);
  color: var(--tc-ink);
  background: rgba(6, 9, 14, 0.30);
  border: 1px solid rgba(207, 214, 230, 0.16);
  border-radius: 0;
  opacity: 0.7;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  outline: none;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  transition: background 0.08s, border-color 0.08s, opacity 0.08s, box-shadow 0.08s;
}
.tc-spell .m {
  font-size: 15px;
  font-weight: 700;
  line-height: 16px;
  color: #eef1f8;
  text-shadow: 0 0 3px #000, 0 1px 2px #000;
  font-variant-numeric: tabular-nums;
}
.tc-spell .n {
  font-size: 6px;
  line-height: 8px;
  letter-spacing: 0.06em;
  color: var(--tc-dim);
  white-space: nowrap;
  text-shadow: 0 1px 2px #000;
}
.tc-spell .cdbar {
  position: absolute;
  left: 2px;
  right: 2px;
  bottom: 1px;
  height: 2px;
  opacity: 0;
  background: linear-gradient(90deg, ${EMBER}, ${EMBER}) left / calc(var(--tc-cd, 0) * 100%) 100% no-repeat, rgba(207, 214, 230, 0.12);
}
.tc-spell.sel {
  opacity: 1;
  border-color: rgba(255, 138, 61, 0.92);
  background: rgba(255, 138, 61, 0.17);
  box-shadow: 0 0 10px rgba(255, 138, 61, 0.45), inset 0 0 8px rgba(255, 138, 61, 0.16);
}
.tc-spell.sel .m { color: #ffe2cc; text-shadow: 0 0 8px rgba(255, 138, 61, 0.95), 0 1px 2px #000; }
.tc-spell.sel .n { color: #ffd2a4; }
.tc-spell.cd { opacity: 0.5; }
.tc-spell.cd .m { color: #7f8aa0; text-shadow: none; font-size: 13px; }
.tc-spell.cd .cdbar { opacity: 1; }
.tc-spell.active { border-color: rgba(216, 184, 106, 0.75); }
.tc-spell.active .m { color: var(--tc-gold); text-shadow: 0 0 8px rgba(216, 184, 106, 0.8); }
.tc-spell.casting { animation: tc-cast-glow 0.35s ease-in-out infinite alternate; }
.tc-spell.casting .m { color: #fff3c9; }
@keyframes tc-cast-glow {
  from { box-shadow: 0 0 2px rgba(255, 138, 61, 0.25); }
  to { box-shadow: 0 0 12px rgba(255, 138, 61, 0.9); }
}
/* the new right-thumb buttons */
.tc-btn.hidden { display: none; }
.tc-cast { border-color: rgba(255, 138, 61, 0.42); }
.tc-cast .g { font-size: 22px; color: #ffd9b8; text-shadow: 0 0 6px rgba(255, 138, 61, 0.65), 0 1px 2px #000; }
.tc-broom .g { font-size: 20px; }
.tc-ascend .g, .tc-descend .g { font-size: 17px; }
.tc-cast .t, .tc-broom .t { font-size: 7px; line-height: 9px; letter-spacing: 0.10em; padding-left: 0.10em; }
.tc-ascend .t, .tc-descend .t { font-size: 7px; line-height: 9px; letter-spacing: 0.12em; padding-left: 0.12em; }
.tc-cast .t { color: #ffd2a4; }
.tc-root.fly .tc-broom { border-color: rgba(216, 184, 106, 0.75); }
.tc-root.fly .tc-broom .g { color: var(--tc-gold); text-shadow: 0 0 8px rgba(216, 184, 106, 0.8); }
.tc-root:not(.fly) .tc-flight { display: none; }
.tc-root:not(.dragon) .tc-dragon-btn { display: none; }
.tc-root.dragon .tc-pad,
.tc-root.dragon .tc-spells,
.tc-root.dragon .tc-cast,
.tc-root.dragon .tc-broom,
.tc-root.dragon .tc-dragon,
.tc-root.dragon .tc-stance,
.tc-root.dragon .tc-flight { display: none !important; }
.tc-btn.tc-dragon {
  border-color: rgba(88, 224, 152, 0.56) !important;
  color: #8bf0bd !important;
}
.tc-btn.tc-dragon .t {
  color: rgba(214, 246, 228, 0.92) !important;
}
.tc-btn.tc-dragon-btn {
  border-color: rgba(88, 224, 152, 0.55);
  background: radial-gradient(circle at 42% 35%, rgba(16, 44, 34, 0.74), rgba(4, 10, 9, 0.86));
  color: #e6f7ee;
}
.tc-btn.tc-dBreath {
  border-color: rgba(255, 138, 61, 0.82);
  box-shadow: 0 0 18px rgba(255, 110, 42, 0.24), inset 0 0 14px rgba(255, 138, 61, 0.14);
}
.tc-btn.tc-dBreath .g { font-size: 24px; color: #ffad5c; }
.tc-btn.tc-dLand {
  border-color: rgba(216, 184, 106, 0.62);
}

/* ================================================================
   Ergonomic Arcane-Glass Circular Controls, Ripple, Cooldown Sweep
   & Control Opacity / Ghost Mode (0% visual, 100% live hitbox)
   ================================================================ */
.tc-root {
  --tc-opacity: 1;
}
.tc-stick,
.tc-pad,
.tc-spells,
.tc-btn.tc-flask,
.tc-btn.tc-lock,
.tc-btn.tc-pause,
.tc-btn.tc-extra {
  opacity: var(--tc-opacity, 1);
  transition: opacity 0.22s ease;
}
.tc-root.tc-ghost .tc-stick,
.tc-root.tc-ghost .tc-btn,
.tc-root.tc-ghost .tc-spells {
  opacity: 0 !important;
}
.tc-root.tc-ghost .tc-zone,
.tc-root.tc-ghost .tc-pad,
.tc-root.tc-ghost .tc-btn,
.tc-root.tc-ghost .tc-spells,
.tc-root.tc-ghost .tc-spell {
  pointer-events: auto !important;
}
.tc-root.tc-ghost .tc-tile {
  pointer-events: none !important;
}
.tc-root.tc-ghost.tc-ghost-pulse .tc-btn.rip {
  opacity: 0.35 !important;
  transition: opacity 0.12s ease-out;
}
.tc-root.off.peek {
  opacity: 0.9 !important;
}
.tc-root.off.peek .tc-pad,
.tc-root.off.peek .tc-btn.tc-flask {
  opacity: 0.9 !important;
}

/* Circular obsidian-emerald glass buttons with luminous ivory hairline rim */
.tc-btn {
  border-radius: 50% !important;
  background: radial-gradient(circle at 38% 32%, rgba(28, 48, 42, 0.42), rgba(5, 11, 10, 0.68) 74%) !important;
  border: 1px solid rgba(232, 228, 214, 0.34) !important;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(4px);
  overflow: hidden;
  transition: transform 0.09s ease-out, border-color 0.12s ease, background 0.12s ease, box-shadow 0.12s ease, opacity 0.2s ease !important;
}
.tc-btn::before {
  display: none !important;
}
/* Non-square pad tiles & flask use crisp spaced squircles so they never stretch into ovals */
.tc-btn.tc-tile {
  border-radius: 20px !important;
  transform: scale(0.92);
}
.tc-btn.tc-flask {
  border-radius: 14px !important;
}
.tc-btn.tc-attack {
  border-color: rgba(244, 240, 226, 0.52) !important;
  background: radial-gradient(circle at 38% 32%, rgba(44, 66, 58, 0.5), rgba(6, 13, 12, 0.76) 76%) !important;
}
.tc-btn.on {
  transform: scale(0.92);
  border-color: rgba(216, 184, 106, 0.92) !important;
  background: radial-gradient(circle at 50% 48%, rgba(216, 184, 106, 0.28), rgba(22, 18, 10, 0.78) 78%) !important;
  box-shadow: 0 0 18px rgba(216, 184, 106, 0.38), inset 0 0 12px rgba(255, 232, 178, 0.24);
}
.tc-btn.tc-tile.on {
  transform: scale(0.86);
}
.tc-btn.tc-block.on {
  border-color: rgba(132, 232, 214, 0.92) !important;
  box-shadow: 0 0 22px rgba(120, 234, 212, 0.48), inset 0 0 14px rgba(140, 240, 220, 0.26);
}
.tc-btn.tc-block::after {
  left: 18% !important;
  right: 18% !important;
  bottom: 10% !important;
  border-radius: 2px;
}
.tc-btn .tc-svg {
  width: calc(22px * var(--tc-k, 1));
  height: calc(22px * var(--tc-k, 1));
  display: block;
  color: #f3f0e6;
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.85));
}
.tc-btn.tc-attack .tc-svg {
  width: calc(30px * var(--tc-k, 1));
  height: calc(30px * var(--tc-k, 1));
}
.tc-btn.tc-heavy .tc-svg {
  width: calc(25px * var(--tc-k, 1));
  height: calc(25px * var(--tc-k, 1));
}
.tc-btn.tc-flask .tc-svg {
  width: 20px;
  height: 20px;
  color: #e8c978;
}
.tc-btn.tc-lock .tc-svg,
.tc-btn.tc-pause .tc-svg {
  width: 18px;
  height: 18px;
}
.tc-btn.tc-lock {
  right: max(126px, calc(env(safe-area-inset-right) + 126px)) !important;
  top: max(8px, env(safe-area-inset-top)) !important;
}
.tc-btn.tc-pause {
  right: max(82px, calc(env(safe-area-inset-right) + 82px)) !important;
  top: max(8px, env(safe-area-inset-top)) !important;
}
.tc-btn .g {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  flex-shrink: 0;
}
.tc-btn .t {
  font-size: 7.5px !important;
  letter-spacing: 0.14em !important;
  color: rgba(232, 228, 214, 0.86) !important;
  margin-top: 2px;
}

/* Radial ripple flash on touch */
.tc-ripple {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(248, 244, 228, 0.45) 0%, rgba(216, 184, 106, 0.16) 48%, transparent 72%);
  transform: scale(0.35);
  opacity: 0;
  pointer-events: none;
}
.tc-btn.rip .tc-ripple {
  animation: tc-rip-anim 0.24s ease-out forwards;
}
@keyframes tc-rip-anim {
  0% { transform: scale(0.35); opacity: 0.85; }
  100% { transform: scale(1.18); opacity: 0; }
}

/* Live radial cooldown sweep on CAST button */
.tc-btn.tc-cast::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(rgba(4, 10, 9, 0.78) calc(var(--tc-cast-cd, 0) * 360deg), transparent 0deg);
  pointer-events: none;
}

/* Breathing Style 1-tap switcher accent */
.tc-btn.tc-stance {
  border-color: color-mix(in srgb, var(--tc-stance, #46c8ff) 72%, rgba(232, 228, 214, 0.25)) !important;
  color: var(--tc-stance, #46c8ff) !important;
}
.tc-btn.tc-stance .t {
  color: rgba(242, 238, 226, 0.92) !important;
}

/* Refined thumbstick ring & knob */
.tc-disc {
  background: radial-gradient(circle, rgba(16, 36, 30, 0.22) 0%, rgba(4, 10, 9, 0.42) 72%, rgba(226, 222, 208, 0.06) 100%) !important;
  border: 1px solid rgba(232, 228, 214, 0.24);
  box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.35);
}
.tc-knob {
  border-radius: 50% !important;
  background: radial-gradient(circle at 38% 34%, rgba(242, 238, 226, 0.24), rgba(8, 18, 15, 0.78) 76%) !important;
  border: 1px solid rgba(242, 238, 226, 0.48) !important;
  color: #f6f3ea !important;
}
.tc-knob::before { display: none !important; }
.tc-stick.on .tc-knob {
  border-color: rgba(216, 184, 106, 0.9) !important;
  box-shadow: 0 0 14px rgba(216, 184, 106, 0.35);
}

/* Refined spell strip */
.tc-spells {
  border-color: rgba(232, 228, 214, 0.24) !important;
  background: rgba(5, 11, 10, 0.62) !important;
  backdrop-filter: blur(5px);
}
.tc-spell {
  border-color: rgba(226, 222, 208, 0.16) !important;
  background: rgba(12, 24, 20, 0.44) !important;
}
.tc-spell.sel {
  border-color: rgba(216, 184, 106, 0.9) !important;
  background: rgba(216, 184, 106, 0.18) !important;
}
@media (prefers-reduced-motion: reduce) {
  .tc-btn, .tc-stick, .tc-ripple { transition: none !important; animation: none !important; }
}
`;

export function injectTouchStyle() {
  if (typeof document === 'undefined' || document.getElementById?.('ab-touch-style')) return;
  const style = document.createElement('style');
  style.id = 'ab-touch-style';
  style.textContent = CSS;
  (document.head ?? document.body)?.appendChild(style);
}
