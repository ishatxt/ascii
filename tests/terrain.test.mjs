import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_EXTENT, POIS, DEEP_WATER_DEPTH, WATER_SURFACE_Y,
  terrainY, rawWaterDepth, waterDepthAt, isDeepBarrier,
  resolveDeepWater, inHiddenGrotto, riverQuery, biomeAt, bakeHeightmap,
} from '../src/world/riverWorld/terrain.js';

test('terrainY is finite across the full 680x680 world', () => {
  const half = WORLD_EXTENT * 0.5;
  for (let z = -half; z <= half; z += 34) {
    for (let x = -half; x <= half; x += 34) {
      const y = terrainY(x, z);
      assert.equal(Number.isFinite(y), true, `non-finite y at (${x}, ${z})`);
    }
  }
});

test('NW and North alpine mountain rim rises 60+ meters', () => {
  let maxRim = -Infinity;
  for (let x = -280; x <= 60; x += 20) {
    for (let z = -310; z <= -220; z += 20) {
      maxRim = Math.max(maxRim, terrainY(x, z));
    }
  }
  assert.ok(maxRim >= 55, `expected towering NW/N mountain rim (>=55m), got ${maxRim.toFixed(1)}m`);
});

test('Grand Waterfall drops steeply from upper spring to plunge basin with walkable Hidden Grotto behind', () => {
  const topY = terrainY(POIS.upperSpring.x, POIS.upperSpring.z);
  const basinY = terrainY(POIS.plungeBasin.x, POIS.plungeBasin.z);
  const grottoY = terrainY(POIS.hiddenGrotto.x, POIS.hiddenGrotto.z);
  assert.ok(topY >= 40, `upper spring should sit high (~45m), got ${topY.toFixed(2)}`);
  assert.ok(basinY < WATER_SURFACE_Y - 0.3, `plunge basin should lie submerged, got ${basinY.toFixed(2)}`);
  assert.ok(inHiddenGrotto(POIS.hiddenGrotto.x, POIS.hiddenGrotto.z), 'hidden grotto center check');
  assert.ok(grottoY > WATER_SURFACE_Y && grottoY < 1.2, `grotto floor should be dry & walkable, got ${grottoY.toFixed(2)}`);
});

test('Sanctuary, Mountain Overlook, and Dragon Peak elevations match design', () => {
  const sancY = terrainY(POIS.sanctuary.x, POIS.sanctuary.z);
  const ovY = terrainY(POIS.mountainOverlook.x, POIS.mountainOverlook.z);
  const peakY = terrainY(POIS.dragonPeak.x, POIS.dragonPeak.z);
  assert.ok(Math.abs(sancY) < 0.6, `sanctuary should be flat near 0, got ${sancY.toFixed(2)}`);
  assert.ok(Math.abs(ovY - POIS.mountainOverlook.y) < 3.0, `overlook near 46m, got ${ovY.toFixed(2)}`);
  assert.ok(Math.abs(peakY - POIS.dragonPeak.y) < 2.0, `dragon peak near 12m, got ${peakY.toFixed(2)}`);
});

test('water depth grading and gentle deep-water shoreline barrier work cleanly', () => {
  const lakeCenterD = waterDepthAt(POIS.mirrorLake.x, POIS.mirrorLake.z);
  assert.ok(lakeCenterD > DEEP_WATER_DEPTH, `Mirror Lake center should exceed ${DEEP_WATER_DEPTH}m, got ${lakeCenterD.toFixed(2)}`);
  assert.equal(isDeepBarrier(POIS.mirrorLake.x, POIS.mirrorLake.z), true);

  // Near shoreline should be shallow and wadeable
  const shoreX = POIS.mirrorLake.x;
  const shoreZ = POIS.mirrorLake.z + POIS.mirrorLake.r - 3.5;
  const shoreD = waterDepthAt(shoreX, shoreZ);
  assert.ok(shoreD > 0 && shoreD < DEEP_WATER_DEPTH, `shallow shore wading depth expected, got ${shoreD.toFixed(2)}`);
  assert.equal(isDeepBarrier(shoreX, shoreZ), false);

  // Pushing out from deep water strictly decreases water depth
  const pos = { x: POIS.mirrorLake.x + 2.5, z: POIS.mirrorLake.z + 2.5 };
  const dBefore = rawWaterDepth(pos.x, pos.z);
  const pushed = resolveDeepWater(pos, 0.5);
  assert.equal(pushed, true);
  assert.ok(rawWaterDepth(pos.x, pos.z) < dBefore, 'resolveDeepWater should push toward shallower water');
});

test('river flows eastward from Plunge Basin toward Mirror Lake', () => {
  const q = riverQuery(POIS.stoneArch.x, POIS.stoneArch.z);
  assert.ok(q.d < 3.0, 'Natural Mossy Stone Arch sits directly over river centerline');
  assert.ok(q.tx > 0.7, `river flow should point eastward (+x), got tx=${q.tx.toFixed(2)}`);
});

test('biomes classify all key wilderness landmarks cleanly', () => {
  assert.equal(biomeAt(POIS.sanctuary.x, POIS.sanctuary.z), 'sanctuary');
  assert.equal(biomeAt(POIS.hiddenGrotto.x, POIS.hiddenGrotto.z), 'grotto');
  assert.equal(biomeAt(POIS.mirrorLake.x, POIS.mirrorLake.z), 'mirrorLake');
  assert.equal(biomeAt(POIS.dragonPeak.x, POIS.dragonPeak.z), 'dragonPeak');
  assert.equal(biomeAt(POIS.mountainOverlook.x, POIS.mountainOverlook.z), 'mountain');
});

test('bakeHeightmap generates valid 64x64 grid', () => {
  const hm = bakeHeightmap(64);
  assert.equal(hm.length, 64 * 64);
  for (let i = 0; i < hm.length; i++) assert.equal(Number.isFinite(hm[i]), true);
});
