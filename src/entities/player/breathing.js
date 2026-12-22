/* Three Breathing Styles with Form Stances & Combos for AVADRA.
 *
 * Pure data + helpers (no Three.js dependency so unit-testable with node:test).
 * Styles:
 *   1. serpent  — Serpent / Mist Breath   (emerald aura, low S-curve, curving mist step)
 *   2. flame    — Blue-Flame Breath       (arcane cyan-blue aura, tall duelist poise, explosive surge)
 *   3. tempest  — Tempest / Thunder Breath (silver-gold aura, tight sprinter crouch, flash-step)
 */

export const BREATHING_ORDER = ['serpent', 'flame', 'tempest'];

export const BREATHING_STYLES = {
  serpent: {
    id: 'serpent',
    name: 'Serpent Breath',
    short: 'SERPENT',
    element: 'Mist',
    icon: 'serpent',
    hex: '#3be6a0',
    hexDim: '#125c42',
    rgb: [0.23, 0.90, 0.63],
    tintRGB: [0.24, 0.95, 0.62],
    ghostColors: ['#6dffbe', '#1da873', '#0b3828'],
    breathPeriod: 2.35,
    breathAmp: 0.032,
    posture: {
      bodyY: -0.055,
      pelvX: 0.08,
      pelvY: -0.34,
      pelvZ: -0.055,
      spX: 0.05,
      spY: 0.28,
      spZ: 0.075,
      hdX: -0.08,
      hdY: 0.14,
      hdZ: -0.04,
      neckX: -0.04,
      neckY: 0.06,
      rClX: -0.04,
      rClY: -0.14,
      rClZ: -0.08,
      lClX: 0.05,
      lClY: 0.12,
      lClZ: 0.06,
      rWrX: 0.0,
      rWrY: 0.0,
      rWrZ: -0.12,
      kneeBend: 0.075,
      swayAmp: 0.036,
      tremor: 0.0,
    },
    dodge: {
      distMult: 1.08,
      durMult: 0.94,
      curveBias: 0.42,
      sparkCount: 16,
      afterimages: 4,
    },
    forms: [
      { n: 1, roman: 'I', name: 'Coiling Fang', hint: 'Low diagonal whip-lash' },
      { n: 2, roman: 'II', name: 'Veil Sweep', hint: '270 deg sweeping mist arc' },
      { n: 3, roman: 'III', name: 'Viper Arch', hint: 'Deep back-lean twin-helix cast' },
    ],
    wandReady: {
      x: 0.44,
      y: -0.08,
      z: -0.06,
      tx: 0.22,
      ty: 0.08,
      tz: 0.95,
    },
  },
  flame: {
    id: 'flame',
    name: 'Blue-Flame Breath',
    short: 'BLUE-FLAME',
    element: 'Arcane',
    icon: 'flame',
    hex: '#46c8ff',
    hexDim: '#104970',
    rgb: [0.27, 0.78, 1.00],
    tintRGB: [0.26, 0.78, 1.00],
    ghostColors: ['#8ee4ff', '#2788d8', '#0d2b4f'],
    breathPeriod: 3.15,
    breathAmp: 0.040,
    posture: {
      bodyY: 0.02,
      pelvX: -0.02,
      pelvY: -0.12,
      pelvZ: 0.0,
      spX: -0.06,
      spY: 0.06,
      spZ: 0.0,
      hdX: 0.04,
      hdY: 0.04,
      hdZ: 0.0,
      neckX: 0.02,
      neckY: 0.02,
      rClX: 0.04,
      rClY: -0.06,
      rClZ: 0.03,
      lClX: 0.02,
      lClY: 0.04,
      lClZ: -0.02,
      rWrX: 0.05,
      rWrY: 0.0,
      rWrZ: 0.0,
      kneeBend: 0.0,
      swayAmp: 0.014,
      tremor: 0.0,
    },
    dodge: {
      distMult: 1.05,
      durMult: 1.0,
      curveBias: 0.0,
      sparkCount: 22,
      afterimages: 3,
    },
    forms: [
      { n: 1, roman: 'I', name: 'Sovereign Flick', hint: 'High poised diagonal lance' },
      { n: 2, roman: 'II', name: 'Cinder Halo', hint: 'Wide rotation scorching grass' },
      { n: 3, roman: 'III', name: 'Infernal Decree', hint: 'Back-bend concussive arcane wave' },
    ],
    wandReady: {
      x: 0.36,
      y: 0.24,
      z: 0.34,
      tx: 0.08,
      ty: 0.22,
      tz: 0.96,
    },
  },
  tempest: {
    id: 'tempest',
    name: 'Tempest Breath',
    short: 'TEMPEST',
    element: 'Thunder',
    icon: 'tempest',
    hex: '#ffe184',
    hexDim: '#6d5418',
    rgb: [1.00, 0.88, 0.52],
    tintRGB: [1.00, 0.88, 0.48],
    ghostColors: ['#fff4bd', '#d4a63a', '#4a3510'],
    breathPeriod: 1.45,
    breathAmp: 0.026,
    posture: {
      bodyY: -0.105,
      pelvX: 0.22,
      pelvY: -0.44,
      pelvZ: -0.02,
      spX: 0.14,
      spY: 0.16,
      spZ: 0.02,
      hdX: -0.22,
      hdY: 0.22,
      hdZ: 0.0,
      neckX: -0.10,
      neckY: 0.10,
      rClX: 0.06,
      rClY: -0.18,
      rClZ: -0.05,
      lClX: 0.08,
      lClY: 0.22,
      lClZ: 0.04,
      rWrX: -0.08,
      rWrY: 0.06,
      rWrZ: 0.0,
      kneeBend: 0.135,
      swayAmp: 0.012,
      tremor: 0.011,
    },
    dodge: {
      distMult: 1.32,
      durMult: 0.72,
      curveBias: 0.0,
      sparkCount: 20,
      afterimages: 5,
    },
    forms: [
      { n: 1, roman: 'I', name: 'First Flash', hint: 'Near-zero windup hip-snap' },
      { n: 2, roman: 'II', name: 'Forked Volley', hint: 'Alternating L/R torso-twist burst' },
      { n: 3, roman: 'III', name: 'Sky-Split Lunge', hint: 'Compressed upward piercing beam' },
    ],
    wandReady: {
      x: 0.28,
      y: -0.14,
      z: 0.02,
      tx: 0.14,
      ty: 0.0,
      tz: 0.99,
    },
  },
};

export const DEFAULT_STANCE_ID = 'flame';

export function isBreathingStyle(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(BREATHING_STYLES, id);
}

export function getBreathingStyle(id) {
  return (isBreathingStyle(id) && BREATHING_STYLES[id]) || BREATHING_STYLES[DEFAULT_STANCE_ID];
}

export function nextBreathingStyle(id, dir = 1) {
  const idx = BREATHING_ORDER.indexOf(isBreathingStyle(id) ? id : DEFAULT_STANCE_ID);
  const step = dir < 0 ? -1 : 1;
  const next = (idx + step + BREATHING_ORDER.length) % BREATHING_ORDER.length;
  return BREATHING_STYLES[BREATHING_ORDER[next]];
}

export function getBreathingForm(id, formNum = 1) {
  const st = getBreathingStyle(id);
  const n = Math.max(1, Math.min(3, Math.round(formNum || 1)));
  return st.forms[n - 1];
}

/** Envelope for the 180ms stance-shift wave (0 at edges, 1 at peak). */
export function stanceShiftEnvelope(shiftT, duration = 0.18) {
  if (!(shiftT > 0) || !(duration > 0)) return 0;
  const u = Math.max(0, Math.min(1, shiftT / duration));
  return Math.sin(u * Math.PI);
}

/** Normalized chest breath signal in [-1, 1] for a given style and time. */
export function breathWave(id, t) {
  const st = getBreathingStyle(id);
  const p = st.breathPeriod || 2.8;
  const phase = (t / p) * Math.PI * 2;
  // Slightly asymmetric inhale/exhale feels more alive than a pure sine.
  return Math.sin(phase) * 0.85 + Math.sin(phase * 2 - 0.6) * 0.15;
}
