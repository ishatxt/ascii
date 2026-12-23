// Pure inline SVG filigree flourishes, arcane emblems, and crisp mobile action icons.
// All shapes are symmetrical vector geometry styled via currentColor so CSS drives glow/opacity.

function createSvg(viewBox, className, markup, attrs = {}) {
  if (typeof document === 'undefined' || typeof document.createElementNS !== 'function') return null;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (className) svg.setAttribute('class', className);
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, String(v));
  svg.innerHTML = markup;
  return svg;
}

/** Symmetrical Hollow Knight–inspired upper/lower title filigree crest. */
export function makeTitleFiligree(kind = 'top') {
  const flip = kind === 'bottom' ? ' transform="scale(1,-1) translate(0,-44)"' : '';
  return createSvg(
    '0 0 560 44',
    `ab-hk-filigree ab-hk-filigree-${kind}`,
    `<g${flip} stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M28 24 C86 24 128 24 186 22 C216 21 236 11 262 11 C272 11 277 15 280 20 C283 15 288 11 298 11 C324 11 344 21 374 22 C432 24 474 24 532 24" stroke-width="1.15" opacity="0.88"/>
      <path d="M68 24 C108 16 146 13 184 18 C206 21 226 30 250 30 C266 30 274 27 280 22 C286 27 294 30 310 30 C334 30 354 21 376 18 C414 13 452 16 492 24" stroke-width="0.9" opacity="0.52"/>
      <path d="M180 22 C168 12 156 10 148 16 C158 17 166 20 174 23" stroke-width="0.95" opacity="0.68"/>
      <path d="M380 22 C392 12 404 10 412 16 C402 17 394 20 386 23" stroke-width="0.95" opacity="0.68"/>
      <path d="M236 14 C228 6 218 5 212 9 C222 10 230 14 238 18" stroke-width="0.85" opacity="0.6"/>
      <path d="M324 14 C332 6 342 5 348 9 C338 10 330 14 322 18" stroke-width="0.85" opacity="0.6"/>
      <path d="M280 4 L285 11 L280 18 L275 11 Z" fill="currentColor" stroke-width="0.8" opacity="0.95"/>
      <circle cx="280" cy="30" r="2.2" fill="currentColor" stroke="none" opacity="0.85"/>
      <circle cx="24" cy="24" r="1.8" fill="currentColor" stroke="none" opacity="0.7"/>
      <circle cx="536" cy="24" r="1.8" fill="currentColor" stroke="none" opacity="0.7"/>
      <circle cx="136" cy="24" r="1.4" fill="currentColor" stroke="none" opacity="0.55"/>
      <circle cx="424" cy="24" r="1.4" fill="currentColor" stroke="none" opacity="0.55"/>
    </g>`,
  );
}

/** Pulsing central arcane rune crest (serpent / owl / twin horns motif). */
export function makeArcaneCrest() {
  return createSvg(
    '0 0 88 88',
    'ab-hk-crest',
    `<g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="44" cy="44" r="28" stroke-width="0.9" opacity="0.34" stroke-dasharray="3 4"/>
      <circle cx="44" cy="44" r="21" stroke-width="1.15" opacity="0.72"/>
      <path d="M44 10 L49 23 L44 33 L39 23 Z" fill="currentColor" fill-opacity="0.18" stroke-width="1.1"/>
      <path d="M44 78 L49 65 L44 55 L39 65 Z" fill="currentColor" fill-opacity="0.18" stroke-width="1.1"/>
      <path d="M26 20 C24 34 30 42 44 44 C58 42 64 34 62 20 C56 29 50 32 44 33 C38 32 32 29 26 20 Z" stroke-width="1.15" fill="currentColor" fill-opacity="0.09"/>
      <path d="M16 44 C26 39 34 39 44 44 C54 49 62 49 72 44" stroke-width="0.95" opacity="0.65"/>
      <path d="M44 36 L49 44 L44 52 L39 44 Z" fill="currentColor" stroke="none" opacity="0.92"/>
      <circle cx="34" cy="40" r="1.4" fill="currentColor" stroke="none" opacity="0.7"/>
      <circle cx="54" cy="40" r="1.4" fill="currentColor" stroke="none" opacity="0.7"/>
    </g>`,
  );
}

/** Symmetrical hairline divider for Pause / Options / Realms headers. */
export function makeHeaderFiligree() {
  return createSvg(
    '0 0 320 20',
    'ab-hk-divider',
    `<g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M8 10 L132 10 M188 10 L312 10" stroke-width="0.9" opacity="0.5"/>
      <path d="M132 10 C142 10 148 4 156 6 C158 7 159 8 160 10 C161 8 162 7 164 6 C172 4 178 10 188 10" stroke-width="1.1" opacity="0.88"/>
      <path d="M132 10 C142 10 148 16 156 14 C158 13 159 12 160 10 C161 12 162 13 164 14 C172 16 178 10 188 10" stroke-width="0.85" opacity="0.45"/>
      <path d="M160 3 L164.5 10 L160 17 L155.5 10 Z" fill="currentColor" fill-opacity="0.85" stroke="none"/>
      <circle cx="116" cy="10" r="1.4" fill="currentColor" stroke="none" opacity="0.6"/>
      <circle cx="204" cy="10" r="1.4" fill="currentColor" stroke="none" opacity="0.6"/>
    </g>`,
  );
}

/** Flanking Hollow Knight–style selection emblem pointer (`left` or `right`). */
export function makeMenuPointer(side = 'left') {
  const flip = side === 'right' ? ' transform="scale(-1,1) translate(-34,0)"' : '';
  return createSvg(
    '0 0 34 14',
    `ab-hk-ptr ab-hk-ptr-${side}`,
    `<g${flip} stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M2 7 C10 7 14 2.5 21 2.5 C24 2.5 27 4.5 30 7 C27 9.5 24 11.5 21 11.5 C14 11.5 10 7 2 7 Z" stroke-width="0.9" opacity="0.82"/>
      <path d="M22 4 L27 7 L22 10 L24 7 Z" fill="currentColor" stroke="none" opacity="0.96"/>
      <path d="M10 7 L14 5.2 L12.8 7 L14 8.8 Z" fill="currentColor" stroke="none" opacity="0.72"/>
    </g>`,
  );
}

/** Rotating arcane filigree seal for the atmospheric Loading Screen. */
export function makeLoadingSeal() {
  return createSvg(
    '0 0 180 180',
    'ab-load-seal',
    `<g class="ring-outer" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="90" cy="90" r="78" stroke-width="0.9" opacity="0.34" stroke-dasharray="2 6"/>
      <circle cx="90" cy="90" r="70" stroke-width="1.1" opacity="0.58"/>
      <path d="M90 8 L96 22 L90 30 L84 22 Z" fill="currentColor" fill-opacity="0.75" stroke="none"/>
      <path d="M90 172 L96 158 L90 150 L84 158 Z" fill="currentColor" fill-opacity="0.75" stroke="none"/>
      <path d="M8 90 L22 84 L30 90 L22 96 Z" fill="currentColor" fill-opacity="0.75" stroke="none"/>
      <path d="M172 90 L158 84 L150 90 L158 96 Z" fill="currentColor" fill-opacity="0.75" stroke="none"/>
    </g>
    <g class="ring-mid" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="90,26 145,58 145,122 90,154 35,122 35,58" stroke-width="0.95" opacity="0.46"/>
      <polygon points="90,26 145,122 35,122" stroke-width="0.75" opacity="0.3"/>
      <polygon points="90,154 145,58 35,58" stroke-width="0.75" opacity="0.3"/>
      <circle cx="90" cy="90" r="56" stroke-width="1" stroke-dasharray="14 8" opacity="0.5"/>
    </g>
    <g class="ring-progress" stroke="currentColor" stroke-linecap="round">
      <circle cx="90" cy="90" r="46" stroke-width="2" stroke-dasharray="289" stroke-dashoffset="289" transform="rotate(-90 90 90)" class="ab-load-arc"/>
    </g>
    <g class="seal-core" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="90" cy="90" r="34" stroke-width="0.9" opacity="0.45"/>
      <path d="M74 68 C72 84 78 92 90 94 C102 92 108 84 106 68 C100 76 95 79 90 80 C85 79 80 76 74 68 Z" stroke-width="1.25" fill="currentColor" fill-opacity="0.14"/>
      <path d="M90 54 L94 68 L90 78 L86 68 Z" fill="currentColor" fill-opacity="0.88" stroke="none"/>
      <path d="M90 84 L95 92 L90 100 L85 92 Z" fill="currentColor" stroke="none"/>
      <path d="M90 104 L93 116 L90 124 L87 116 Z" fill="currentColor" fill-opacity="0.7" stroke="none"/>
    </g>`,
  );
}

/** Tiny corner realm emblem icon (sword + crest). */
export function makeCornerEmblem() {
  return createSvg(
    '0 0 24 24',
    'ab-hk-corner-ico',
    `<g stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2 L14.5 9.5 L12 18 L9.5 9.5 Z" fill="currentColor" fill-opacity="0.16"/>
      <path d="M6.5 14.5 L17.5 14.5"/>
      <path d="M12 18 L12 22"/>
      <circle cx="12" cy="9.5" r="1.2" fill="currentColor" stroke="none"/>
    </g>`,
  );
}

const TOUCH_ICON_PATHS = {
  attack: `<g stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 5 L9 15" /><path d="M19 5 L14.5 5.6 L8.6 11.5 L12.5 15.4 L18.4 9.5 Z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M6.5 12.5 L11.5 17.5" /><path d="M8.5 15.5 L5.5 18.5" /><circle cx="5" cy="19" r="1" fill="currentColor" stroke="none"/>
  </g>`,
  heavy: `<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3 L14.8 11 L12 17.5 L9.2 11 Z" fill="currentColor" fill-opacity="0.22"/>
    <path d="M6 14 L18 14" /><path d="M12 17.5 L12 21.5" /><path d="M4.5 7.5 L7.5 9 M19.5 7.5 L16.5 9" opacity="0.72"/>
  </g>`,
  block: `<g stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3 L19 6 L18 13.5 C17.3 17.2 14.9 19.6 12 21 C9.1 19.6 6.7 17.2 6 13.5 L5 6 Z" fill="currentColor" fill-opacity="0.16"/>
    <path d="M12 6.5 L12 17.5" opacity="0.75"/><path d="M8.5 11.5 L15.5 11.5" opacity="0.75"/>
  </g>`,
  dodge: `<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 17 C8 16 11 11 15 5 C14.5 10.5 16.5 12 20 12 C16 14.5 13 18.5 8 19 C6 19.2 4.8 18.3 4 17 Z" fill="currentColor" fill-opacity="0.18"/>
    <path d="M3.5 11.5 L9.5 11.5" opacity="0.65"/><path d="M2.5 8.5 L7 8.5" opacity="0.45"/>
  </g>`,
  flask: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10 3.5 L14 3.5 M10.5 3.5 L10.5 7.5 L6.2 14.5 C5.4 15.8 6 19 8.8 20 L15.2 20 C18 19 18.6 15.8 17.8 14.5 L13.5 7.5 L13.5 3.5" fill="currentColor" fill-opacity="0.18"/>
    <path d="M7.6 14.5 L16.4 14.5" opacity="0.75"/><circle cx="12" cy="17" r="1.2" fill="currentColor" stroke="none"/>
  </g>`,
  lock: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
    <circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>
    <path d="M12 2.5 L12 6 M12 18 L12 21.5 M2.5 12 L6 12 M18 12 L21.5 12"/>
  </g>`,
  pause: `<g fill="currentColor">
    <rect x="7" y="5" width="3.2" height="14" rx="1"/>
    <rect x="13.8" y="5" width="3.2" height="14" rx="1"/>
  </g>`,
  cast: `<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2.5 L14.1 9.4 L21 12 L14.1 14.6 L12 21.5 L9.9 14.6 L3 12 L9.9 9.4 Z" fill="currentColor" fill-opacity="0.22"/>
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>
  </g>`,
  broom: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.5 19.5 L14.5 9.5" />
    <path d="M13 8 L16 11 L20.5 5.5 C19.5 4.2 17.5 3.6 15.8 4.4 Z" fill="currentColor" fill-opacity="0.22"/>
    <path d="M5.5 14 C7 14 8.5 15.2 9.5 16.5" opacity="0.65"/>
  </g>`,
  mount: `<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 4 L19 10 L16 19 L8 19 L5 10 Z" fill="currentColor" fill-opacity="0.16"/>
    <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/>
  </g>`,
  ascend: `<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 15 L12 8.5 L18 15"/><path d="M8.5 18 L12 14 L15.5 18" opacity="0.6"/>
  </g>`,
  descend: `<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 9 L12 15.5 L18 9"/><path d="M8.5 6 L12 10 L15.5 6" opacity="0.6"/>
  </g>`,
  eye: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2.5 12 C5 7.5 8.3 5.5 12 5.5 C15.7 5.5 19 7.5 21.5 12 C19 16.5 15.7 18.5 12 18.5 C8.3 18.5 5 16.5 2.5 12 Z"/>
    <circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.25"/>
  </g>`,
  eyeOff: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 3 L21 21"/>
    <path d="M10.5 5.7 A7.2 7.2 0 0 1 12 5.5 C15.7 5.5 19 7.5 21.5 12 A13 13 0 0 1 18.2 16"/>
    <path d="M6.2 8.2 A13 13 0 0 0 2.5 12 C5 16.5 8.3 18.5 12 18.5 C13.5 18.5 14.9 18.2 16.2 17.5"/>
  </g>`,
  cam: `<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="7" width="13" height="10" rx="2" fill="currentColor" fill-opacity="0.14"/>
    <path d="M16 10.5 L21 8 L21 16 L16 13.5 Z" fill="currentColor" fill-opacity="0.22"/>
  </g>`,
  stance: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3.5 L19.5 12 L12 20.5 L4.5 12 Z" fill="currentColor" fill-opacity="0.14"/>
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>
    <path d="M12 6.8 L12 8.4 M12 15.6 L12 17.2 M6.8 12 L8.4 12 M15.6 12 L17.2 12" opacity="0.7"/>
  </g>`,
  serpent: `<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6.5 19 C4.5 15.5 7 13 11 12 C15 11 18 9 16 5.5 C14.8 3.6 11.8 4 11.2 6" fill="none"/>
    <circle cx="15.4" cy="6.2" r="1.1" fill="currentColor" stroke="none"/>
    <path d="M17.2 5 L20 4.2 M17.5 6.8 L19.6 7.2" stroke-width="1.2" opacity="0.7"/>
  </g>`,
  flame: `<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3 C14 7.5 18.5 9.8 18.5 14.5 C18.5 18.2 15.6 20.8 12 20.8 C8.4 20.8 5.5 18.2 5.5 14.5 C5.5 11.4 7.4 9.5 8.8 8 C8.6 10 9.6 11 10.6 11 C10.4 8 11.2 5.6 12 3 Z" fill="currentColor" fill-opacity="0.22"/>
    <path d="M12 12.5 C13.2 14.2 14.4 15.2 14.4 17 C14.4 18.4 13.3 19.4 12 19.4 C10.7 19.4 9.6 18.4 9.6 17 C9.6 15.6 10.8 14.4 12 12.5 Z" fill="currentColor" fill-opacity="0.45" stroke="none"/>
  </g>`,
  tempest: `<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M13.5 3 L6 13 H12 L10.5 21 L18 11 H12 Z" fill="currentColor" fill-opacity="0.22"/>
  </g>`,
  dragon: `<g stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 6 C9 4 5.5 4.5 3 8 C6 8.5 7.5 10 8.5 12 C6.5 12.5 5 14 4.5 16 C7.5 15 10 14.8 12 17 C14 14.8 16.5 15 19.5 16 C19 14 17.5 12.5 15.5 12 C16.5 10 18 8.5 21 8 C18.5 4.5 15 4 12 6 Z" fill="currentColor" fill-opacity="0.22"/>
    <path d="M12 6 L12 18.5" stroke-width="1.3"/>
    <circle cx="12" cy="9.5" r="1.2" fill="currentColor" stroke="none"/>
  </g>`,
};

/** Crisp inline SVG icon for mobile controls and quick-toggle HUD actions. */
export function makeTouchIcon(name, className = 'tc-svg') {
  const path = TOUCH_ICON_PATHS[name] ?? TOUCH_ICON_PATHS.cast;
  return createSvg('0 0 24 24', className, path);
}
