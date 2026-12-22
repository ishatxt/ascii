import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREATHING_ORDER,
  BREATHING_STYLES,
  DEFAULT_STANCE_ID,
  isBreathingStyle,
  getBreathingStyle,
  nextBreathingStyle,
  getBreathingForm,
  stanceShiftEnvelope,
  breathWave,
} from '../src/entities/player/breathing.js';
import { DIM } from '../src/entities/player/heroDims.js';

test('breathing styles cover serpent, flame, and tempest with finite palettes & postures', () => {
  assert.deepEqual(BREATHING_ORDER, ['serpent', 'flame', 'tempest']);
  assert.equal(isBreathingStyle(DEFAULT_STANCE_ID), true);
  assert.equal(isBreathingStyle('invalid'), false);
  for (const id of BREATHING_ORDER) {
    const st = BREATHING_STYLES[id];
    assert.equal(st.id, id);
    assert.match(st.hex, /^#[0-9a-f]{6}$/i);
    assert.equal(st.rgb.length, 3);
    assert.equal(st.tintRGB.length, 3);
    assert.equal(st.forms.length, 3);
    for (const [k, v] of Object.entries(st.posture)) {
      assert.ok(Number.isFinite(v), `${id}.posture.${k} must be finite`);
    }
    for (const [k, v] of Object.entries(st.wandReady)) {
      assert.ok(Number.isFinite(v), `${id}.wandReady.${k} must be finite`);
    }
    assert.ok(st.dodge.distMult > 0.5 && st.dodge.distMult < 2);
    assert.ok(st.dodge.durMult > 0.3 && st.dodge.durMult < 2);
  }
});

test('nextBreathingStyle wraps cleanly forward and backward', () => {
  assert.equal(nextBreathingStyle('serpent', 1).id, 'flame');
  assert.equal(nextBreathingStyle('flame', 1).id, 'tempest');
  assert.equal(nextBreathingStyle('tempest', 1).id, 'serpent');
  assert.equal(nextBreathingStyle('serpent', -1).id, 'tempest');
  assert.equal(nextBreathingStyle('unknown', 1).id, nextBreathingStyle(DEFAULT_STANCE_ID, 1).id);
  assert.equal(getBreathingStyle('missing').id, DEFAULT_STANCE_ID);
});

test('getBreathingForm clamps cleanly to I, II, III', () => {
  assert.equal(getBreathingForm('serpent', 1).name, 'Coiling Fang');
  assert.equal(getBreathingForm('serpent', 2).name, 'Veil Sweep');
  assert.equal(getBreathingForm('serpent', 3).name, 'Viper Arch');
  assert.equal(getBreathingForm('flame', 0).roman, 'I');
  assert.equal(getBreathingForm('tempest', 99).name, 'Sky-Split Lunge');
});

test('stanceShiftEnvelope and breathWave stay bounded and smooth', () => {
  assert.equal(stanceShiftEnvelope(0, 0.18), 0);
  assert.equal(stanceShiftEnvelope(-1, 0.18), 0);
  assert.equal(stanceShiftEnvelope(0.18, 0.18), Math.sin(Math.PI));
  assert.ok(stanceShiftEnvelope(0.09, 0.18) > 0.99);
  for (const id of BREATHING_ORDER) {
    for (let t = 0; t <= 4; t += 0.1) {
      const w = breathWave(id, t);
      assert.ok(Number.isFinite(w) && w >= -1.01 && w <= 1.01);
    }
  }
});

test('DIM clavicle and neck splits preserve exact legacy rest-pose world positions', () => {
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(DIM.clavicle[i] + DIM.shoulderOff[i] - DIM.shoulder[i]) < 1e-6);
    assert.ok(Math.abs(DIM.neckBase[i] + DIM.headOff[i] - DIM.neck[i]) < 1e-6);
  }
});
