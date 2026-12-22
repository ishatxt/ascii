// Clean Recording ("Ghost") Mode & UI preference controller.
// Persists control opacity (0%–100%), HUD hiding, ghost touch pulse, stick mode, and haptics.

const PREFS_KEY = 'avadra.uiPrefs';
export const OPACITY_PRESETS = [
  { v: 1, label: '100%', name: 'Full' },
  { v: 0.45, label: '45%', name: 'Subtle' },
  { v: 0.15, label: '15%', name: 'Faint Guide' },
  { v: 0, label: '0%', name: 'Ghost' },
];

const DEFAULT_PREFS = {
  controlOpacity: 1,
  hideAllHud: false,
  ghostPulse: false,
  stickMode: 'floating', // 'floating' | 'fixed'
  haptics: true,
};

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

export class RecordingPrefs {
  constructor(game, hudRoot) {
    this.game = game;
    this.hudRoot = hudRoot;
    this.recordingClean = false;
    this.prefs = { ...DEFAULT_PREFS };
    this._listeners = new Set();
    this._toastTimer = null;
    this._lastRestoreTap = 0;
    this._toast = null;
    this._restoreZone = null;
    this._load();
    this._buildDom();
    this._bindHotkeys();
    this.apply();
  }

  _load() {
    try {
      const raw = globalThis.localStorage?.getItem?.(PREFS_KEY);
      if (!raw) return;
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (o.controlOpacity !== undefined) this.prefs.controlOpacity = clamp01(o.controlOpacity);
      if (typeof o.hideAllHud === 'boolean') this.prefs.hideAllHud = o.hideAllHud;
      if (typeof o.ghostPulse === 'boolean') this.prefs.ghostPulse = o.ghostPulse;
      if (o.stickMode === 'floating' || o.stickMode === 'fixed') this.prefs.stickMode = o.stickMode;
      if (typeof o.haptics === 'boolean') this.prefs.haptics = o.haptics;
    } catch {
      /* ignore corrupt storage */
    }
  }

  _save() {
    try {
      globalThis.localStorage?.setItem?.(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* private mode */
    }
  }

  _buildDom() {
    const doc = globalThis.document;
    if (!doc || !this.hudRoot) return;
    const toast = doc.createElement('div');
    toast.className = 'ab-rec-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    this.hudRoot.appendChild(toast);
    this._toast = toast;

    // Subtle top-center invisible double-tap zone to safely exit Clean Recording / Ghost Mode on mobile.
    const zone = doc.createElement('div');
    zone.className = 'ab-rec-restore';
    zone.setAttribute('aria-label', 'Double-tap to restore UI');
    zone.addEventListener('pointerdown', (e) => {
      if (!this.recordingClean && !this.isGhost()) return;
      const now = Number(e.timeStamp || Date.now());
      if (now - this._lastRestoreTap < 380) {
        e.preventDefault?.();
        e.stopPropagation?.();
        this._lastRestoreTap = 0;
        this.restoreUi();
      } else {
        this._lastRestoreTap = now;
      }
    });
    this.hudRoot.appendChild(zone);
    this._restoreZone = zone;
  }

  _bindHotkeys() {
    if (typeof addEventListener !== 'function') return;
    addEventListener('keydown', (e) => {
      const tag = globalThis.document?.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape' && this.recordingClean) {
        this.restoreUi();
      } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (this.recordingClean) this.restoreUi();
      }
    });
  }

  onChange(fn) {
    if (typeof fn === 'function') this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.prefs, this.recordingClean);
      } catch {
        /* listener guard */
      }
    }
  }

  get controlOpacity() {
    return this.prefs.controlOpacity;
  }

  get hideAllHud() {
    return this.prefs.hideAllHud;
  }

  get ghostPulse() {
    return this.prefs.ghostPulse;
  }

  get stickMode() {
    return this.prefs.stickMode;
  }

  get haptics() {
    return this.prefs.haptics;
  }

  isGhost() {
    return this.prefs.controlOpacity <= 0.005;
  }

  setControlOpacity(v, opts = {}) {
    const next = clamp01(v);
    this.prefs.controlOpacity = next;
    this._save();
    this.apply();
    if (opts.toast && next <= 0.005) {
      this.showToast('Ghost Mode ON — Double-tap top center to restore controls');
    }
    this._emit();
  }

  setHideAllHud(on) {
    this.prefs.hideAllHud = !!on;
    this._save();
    this.apply();
    this._emit();
  }

  setGhostPulse(on) {
    this.prefs.ghostPulse = !!on;
    this._save();
    this.apply();
    this._emit();
  }

  setStickMode(mode) {
    this.prefs.stickMode = mode === 'fixed' ? 'fixed' : 'floating';
    this._save();
    this.apply();
    this._emit();
  }

  setHaptics(on) {
    this.prefs.haptics = !!on;
    this._save();
    this.apply();
    this._emit();
  }

  toggleCleanRecording(force) {
    const on = force === undefined ? !this.recordingClean : !!force;
    this.recordingClean = on;
    if (on) {
      this.showToast(
        this.game?.touch?.active
          ? 'Recording Mode ON — Double-tap top center to restore UI'
          : 'Recording Mode ON — Press Esc or H to restore UI',
      );
    } else {
      this.showToast('UI restored', 1100);
    }
    this.apply();
    this._emit();
    return on;
  }

  restoreUi() {
    let changed = false;
    if (this.recordingClean) {
      this.recordingClean = false;
      changed = true;
    }
    if (this.prefs.controlOpacity <= 0.005) {
      this.prefs.controlOpacity = 1;
      this._save();
      changed = true;
    }
    if (changed) {
      this.apply();
      this.showToast('UI & controls restored', 1200);
      this._emit();
    }
  }

  showToast(text, durationMs = 1550) {
    if (!this._toast) return;
    this._toast.textContent = text;
    this._toast.classList.add('on');
    if (this._toastTimer !== null) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toast?.classList?.remove('on');
      this._toastTimer = null;
    }, durationMs);
  }

  apply() {
    const root = this.hudRoot;
    if (root) {
      const clean = this.recordingClean || (this.prefs.hideAllHud && this.isGhost());
      root.classList.toggle('ab-recording-clean', clean);
      root.classList.toggle('ab-ghost-active', this.isGhost());
    }
    const tc = this.game?.touch;
    if (tc?.applyPrefs) {
      tc.applyPrefs(this.prefs);
    }
    const tcRoot = tc?.ui?.root;
    if (tcRoot) {
      const op = this.prefs.controlOpacity;
      if (typeof tcRoot.style?.setProperty === 'function') {
        tcRoot.style.setProperty('--tc-opacity', op.toFixed(2));
      }
      tcRoot.classList.toggle('tc-ghost', op <= 0.005);
      tcRoot.classList.toggle('tc-ghost-pulse', op <= 0.005 && this.prefs.ghostPulse);
    }
    if (this._restoreZone) {
      this._restoreZone.classList.toggle('on', this.recordingClean || this.isGhost());
    }
  }
}
