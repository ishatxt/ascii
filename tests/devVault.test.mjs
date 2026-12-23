import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  devState,
  hashPassphrase,
  verifyDevPassphrase,
  changeDevPassphrase,
  setDevFlag,
  isDevFeatureOn,
  lockDevMode,
  getLockoutRemainingMs,
  resetDevFlagsForTests,
} from '../src/core/devState.js';

function nodeSha256(s) {
  return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
}

test('hashPassphrase matches Node SHA-256 digest', async () => {
  const h = await hashPassphrase('avadra2026');
  assert.equal(h, nodeSha256('avadra2026'));
});

test('locked default hides all gated dev features', () => {
  resetDevFlagsForTests();
  assert.equal(devState.devUnlocked, false);
  for (const key of ['enableCraft', 'enableBreathingStyles', 'enableOwl', 'enableDragonMount', 'godMode']) {
    assert.equal(isDevFeatureOn(key), false, `${key} should be off when locked`);
  }
});

test('verifyDevPassphrase rejects wrong password and triggers cooldown after 3 fails', async () => {
  resetDevFlagsForTests();
  const r1 = await verifyDevPassphrase('wrong-1');
  const r2 = await verifyDevPassphrase('wrong-2');
  const r3 = await verifyDevPassphrase('wrong-3');
  assert.equal(r1.ok, false);
  assert.equal(r2.ok, false);
  assert.equal(r3.ok, false);
  assert.equal(devState.devUnlocked, false);
  assert.ok(getLockoutRemainingMs() > 0, 'cooldown should activate after 3 failed attempts');
  resetDevFlagsForTests();
});

test('verifyDevPassphrase unlocks with default passphrase and toggles flags safely', async () => {
  resetDevFlagsForTests();
  const res = await verifyDevPassphrase('avadra2026');
  assert.equal(res.ok, true);
  assert.equal(devState.devUnlocked, true);

  setDevFlag('enableCraft', true);
  setDevFlag('enableDragonMount', true);
  setDevFlag('dragonScale', 1.45);
  assert.equal(isDevFeatureOn('enableCraft'), true);
  assert.equal(isDevFeatureOn('enableDragonMount'), true);
  assert.equal(devState.dragonScale, 1.45);

  lockDevMode();
  assert.equal(devState.devUnlocked, false);
  assert.equal(isDevFeatureOn('enableCraft'), false);
  assert.equal(isDevFeatureOn('enableDragonMount'), false);
  assert.equal(devState.enableBreathingStyles, false);
  assert.equal(devState.enableOwl, false);
  assert.equal(devState.godMode, false);
});

test('changeDevPassphrase updates active SHA-256 digest', async () => {
  resetDevFlagsForTests();
  assert.equal((await verifyDevPassphrase('avadra2026')).ok, true);
  const changed = await changeDevPassphrase('obsidian99');
  assert.equal(changed.ok, true);
  lockDevMode();
  assert.equal((await verifyDevPassphrase('avadra2026')).ok, false);
  assert.equal((await verifyDevPassphrase('obsidian99')).ok, true);
  // Restore default for clean state
  await changeDevPassphrase('avadra2026');
  lockDevMode();
});
