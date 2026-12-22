import { makeLoadingSeal } from './svgArt.js';

// Atmospheric Hollow Knight–inspired Loading Screen veil.
// Pure DOM + GPU-accelerated CSS transforms/opacity; safe no-op in headless Node environments.

const TIPS = [
  'Tap Block just before impact to parry and shatter posture.',
  'Push the thumbstick to its outer rim to break into a sprint.',
  'Your owl delivers Owl Post across great distances in multiplayer realms.',
  'Press [F4] to toggle between Dense JS and Classic ASCII rendering.',
  'Double-tap the top center of the screen to exit Clean Recording Mode.',
  'Rest beside the bonfire to replenish flasks and mend your guard.',
  'A perfect dodge opens a brief cyan window for devastating critical strikes.',
  'Switch to Ghost Mode (0% opacity) to record clean mobile gameplay.',
];

const SPORE_COUNT = 16;

function injectLoadingStyle() {
  if (typeof document === 'undefined' || document.getElementById('ab-loading-style')) return;
  const s = document.createElement('style');
  s.id = 'ab-loading-style';
  s.textContent = `
.ab-loading {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px;
  background:
    radial-gradient(ellipse 68% 54% at 50% 42%, rgba(18, 48, 40, 0.38) 0%, rgba(4, 8, 7, 0.96) 68%, #040807 100%),
    linear-gradient(180deg, #030706 0%, #06100d 50%, #030605 100%);
  color: #f3f0e6;
  font-family: var(--serif-body, 'Cormorant Garamond', Georgia, serif);
  opacity: 1;
  transition: opacity 0.65s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0.65s;
  overflow: hidden;
  pointer-events: auto;
}
.ab-loading.off {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
.ab-loading.gone { display: none; }
.ab-load-shafts {
  position: absolute;
  inset: -10% 0 0;
  pointer-events: none;
  background:
    linear-gradient(108deg, transparent 22%, rgba(214, 240, 228, 0.045) 31%, transparent 40%),
    linear-gradient(96deg, transparent 48%, rgba(244, 238, 220, 0.05) 54%, transparent 62%),
    linear-gradient(78deg, transparent 62%, rgba(170, 220, 204, 0.035) 70%, transparent 79%);
  opacity: 0.9;
}
.ab-load-spores {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.ab-load-spore {
  position: absolute;
  bottom: -12px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(244, 241, 228, 0.92), rgba(190, 230, 214, 0.25) 60%, transparent 100%);
  will-change: transform, opacity;
  animation: ab-load-rise var(--d, 9s) linear var(--dl, 0s) infinite;
}
@keyframes ab-load-rise {
  0% { transform: translate3d(0, 0, 0) scale(0.7); opacity: 0; }
  18% { opacity: var(--op, 0.55); }
  80% { opacity: var(--op, 0.55); }
  100% { transform: translate3d(var(--dx, 18px), -105vh, 0) scale(1.1); opacity: 0; }
}
.ab-load-seal-wrap {
  position: relative;
  width: 148px;
  height: 148px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #efeae0;
  filter: drop-shadow(0 0 18px rgba(182, 236, 218, 0.18));
  z-index: 1;
}
.ab-load-seal {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.ab-load-seal .ring-outer {
  transform-origin: 90px 90px;
  animation: ab-load-spin 26s linear infinite;
}
.ab-load-seal .ring-mid {
  transform-origin: 90px 90px;
  animation: ab-load-spin-rev 19s linear infinite;
}
.ab-load-seal .seal-core {
  transform-origin: 90px 90px;
  animation: ab-load-breathe 3.6s ease-in-out infinite;
}
.ab-load-arc {
  color: #d7f2e4;
  transition: stroke-dashoffset 0.28s ease-out;
  filter: drop-shadow(0 0 6px rgba(190, 240, 222, 0.72));
}
@keyframes ab-load-spin { to { transform: rotate(360deg); } }
@keyframes ab-load-spin-rev { to { transform: rotate(-360deg); } }
@keyframes ab-load-breathe {
  0%, 100% { opacity: 0.72; transform: scale(0.97); }
  50% { opacity: 1; transform: scale(1.03); }
}
.ab-load-ascii {
  position: absolute;
  font-family: var(--mono, 'JetBrains Mono', monospace);
  font-size: 9px;
  letter-spacing: 0.34em;
  padding-left: 0.34em;
  color: rgba(212, 234, 224, 0.44);
  bottom: -6px;
}
.ab-load-brand {
  position: relative;
  z-index: 1;
  font-family: var(--serif, 'Cinzel', Georgia, serif);
  font-size: clamp(22px, 3vw, 30px);
  font-weight: 500;
  letter-spacing: 0.44em;
  padding-left: 0.44em;
  color: #f6f3ea;
  text-shadow: 0 0 22px rgba(235, 232, 214, 0.28);
  margin-top: 4px;
}
.ab-load-status {
  position: relative;
  z-index: 1;
  font-size: 16px;
  font-style: italic;
  letter-spacing: 0.08em;
  color: #c8d5ce;
  min-height: 22px;
  text-align: center;
}
.ab-load-bar-wrap {
  position: relative;
  z-index: 1;
  width: min(360px, 78vw);
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}
.ab-load-bar {
  position: relative;
  width: 100%;
  height: 2px;
  background: rgba(232, 230, 216, 0.14);
  overflow: hidden;
}
.ab-load-fill {
  height: 100%;
  width: 100%;
  background: linear-gradient(90deg, rgba(118, 198, 174, 0.6), #f3f0e6 70%, #ffffff 100%);
  transform-origin: 0% 50%;
  transform: scaleX(0);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  box-shadow: 0 0 10px rgba(220, 245, 234, 0.65);
}
.ab-load-pct {
  font-family: var(--mono, 'JetBrains Mono', monospace);
  font-size: 10px;
  letter-spacing: 0.26em;
  padding-left: 0.26em;
  color: rgba(226, 224, 212, 0.65);
  font-variant-numeric: tabular-nums;
}
.ab-load-tip {
  position: absolute;
  left: 20px;
  right: 20px;
  bottom: max(22px, env(safe-area-inset-bottom));
  z-index: 1;
  text-align: center;
  font-size: 14px;
  letter-spacing: 0.04em;
  color: rgba(206, 214, 208, 0.62);
  min-height: 20px;
  transition: opacity 0.45s ease;
}
@media (prefers-reduced-motion: reduce) {
  .ab-load-seal .ring-outer,
  .ab-load-seal .ring-mid,
  .ab-load-seal .seal-core,
  .ab-load-spore { animation: none !important; }
  .ab-loading, .ab-load-fill, .ab-load-arc { transition: none !important; }
}
`;
  (document.head ?? document.body)?.appendChild(s);
}

const ARC_LEN = 289;

export class LoadingScreen {
  constructor() {
    this.root = null;
    this.progress = 0;
    this.visible = false;
    this._tipIdx = Math.floor(Math.random() * TIPS.length);
    this._tipTimer = null;
    this._hideTimer = null;
    this._build();
  }

  _build() {
    if (typeof document === 'undefined' || !document.body) return;
    injectLoadingStyle();
    const existing = document.getElementById('ab-loading');
    if (existing) existing.remove();

    const root = document.createElement('div');
    root.id = 'ab-loading';
    root.className = 'ab-loading';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');

    const shafts = document.createElement('div');
    shafts.className = 'ab-load-shafts';
    root.appendChild(shafts);

    const spores = document.createElement('div');
    spores.className = 'ab-load-spores';
    for (let i = 0; i < SPORE_COUNT; i++) {
      const sp = document.createElement('span');
      sp.className = 'ab-load-spore';
      const sz = 2 + (i % 3) * 1.4;
      sp.style.width = `${sz}px`;
      sp.style.height = `${sz}px`;
      sp.style.left = `${(i * 6.3 + 4) % 94}%`;
      sp.style.setProperty('--d', `${8 + (i % 5) * 2.2}s`);
      sp.style.setProperty('--dl', `${-(i * 0.9)}s`);
      sp.style.setProperty('--dx', `${((i % 2 === 0 ? 1 : -1) * (12 + (i % 4) * 9))}px`);
      sp.style.setProperty('--op', String(0.22 + (i % 4) * 0.12));
      spores.appendChild(sp);
    }
    root.appendChild(spores);

    const sealWrap = document.createElement('div');
    sealWrap.className = 'ab-load-seal-wrap';
    const seal = makeLoadingSeal();
    if (seal) sealWrap.appendChild(seal);
    const ascii = document.createElement('div');
    ascii.className = 'ab-load-ascii';
    ascii.textContent = '· ✦ ·';
    sealWrap.appendChild(ascii);
    root.appendChild(sealWrap);

    const brand = document.createElement('div');
    brand.className = 'ab-load-brand';
    brand.textContent = 'AVADRA';
    root.appendChild(brand);

    const status = document.createElement('div');
    status.className = 'ab-load-status';
    status.textContent = 'Awakening the Sanctum...';
    root.appendChild(status);

    const barWrap = document.createElement('div');
    barWrap.className = 'ab-load-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'ab-load-bar';
    const fill = document.createElement('div');
    fill.className = 'ab-load-fill';
    bar.appendChild(fill);
    const pct = document.createElement('div');
    pct.className = 'ab-load-pct';
    pct.textContent = '0%';
    barWrap.appendChild(bar);
    barWrap.appendChild(pct);
    root.appendChild(barWrap);

    const tip = document.createElement('div');
    tip.className = 'ab-load-tip';
    tip.textContent = TIPS[this._tipIdx];
    root.appendChild(tip);

    document.body.appendChild(root);
    this.root = root;
    this.statusEl = status;
    this.fillEl = fill;
    this.pctEl = pct;
    this.tipEl = tip;
    this.arcEl = root.querySelector('.ab-load-arc');
    this.visible = true;
    this._startTips();
  }

  _startTips() {
    this._stopTips();
    if (typeof setInterval !== 'function') return;
    this._tipTimer = setInterval(() => {
      if (!this.visible || !this.tipEl) return;
      this.tipEl.style.opacity = '0';
      setTimeout(() => {
        if (!this.visible || !this.tipEl) return;
        this._tipIdx = (this._tipIdx + 1) % TIPS.length;
        this.tipEl.textContent = TIPS[this._tipIdx];
        this.tipEl.style.opacity = '1';
      }, 280);
    }, 3600);
  }

  _stopTips() {
    if (this._tipTimer !== null) {
      clearInterval(this._tipTimer);
      this._tipTimer = null;
    }
  }

  show(message = 'Awakening the Sanctum...', progress = 0.08) {
    if (!this.root) this._build();
    if (!this.root) return;
    if (this._hideTimer !== null) {
      clearTimeout(this._hideTimer);
      this._hideTimer = null;
    }
    this.visible = true;
    this.progress = 0;
    this.root.classList.remove('gone', 'off');
    this.setProgress(progress, message);
    this._startTips();
  }

  setProgress(p, message) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0));
    this.progress = Math.max(this.progress, clamped);
    if (clamped < 0.1) this.progress = clamped;
    if (this.fillEl) this.fillEl.style.transform = `scaleX(${this.progress.toFixed(3)})`;
    if (this.pctEl) this.pctEl.textContent = `${Math.round(this.progress * 100)}%`;
    if (this.arcEl) this.arcEl.setAttribute('stroke-dashoffset', (ARC_LEN * (1 - this.progress)).toFixed(1));
    if (message && this.statusEl) this.statusEl.textContent = message;
  }

  hideAfterFrames(frames = 2) {
    if (!this.root || !this.visible) return;
    this.setProgress(1, 'Entering Duskmere...');
    let left = Math.max(1, frames);
    const step = () => {
      left--;
      if (left <= 0) {
        this.hide();
        return;
      }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(step);
      else setTimeout(step, 16);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(step);
    else setTimeout(step, 16);
  }

  hide() {
    if (!this.root) return;
    this.visible = false;
    this._stopTips();
    this.root.classList.add('off');
    if (this._hideTimer !== null) clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(() => {
      if (!this.visible && this.root) this.root.classList.add('gone');
      this._hideTimer = null;
    }, 700);
  }
}
