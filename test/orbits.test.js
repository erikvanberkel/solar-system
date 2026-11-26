import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orbitAnomalies } from '../src/astro/ephemeris.js';
import { screenRadiusPx } from '../src/scene/screen.js';

test('orbit samples start and end at the planet and are dense near it', () => {
  const a = orbitAnomalies(1.0, 1024);
  assert.equal(a.length, 1025);
  assert.equal(a[0], 1.0);
  assert.ok(Math.abs(a[1024] - (1 + 2 * Math.PI)) < 1e-12);
  for (let k = 1; k <= 1024; k++) assert.ok(a[k] > a[k - 1], `not increasing at ${k}`);
  assert.ok(a[1] - a[0] < 0.15 * ((2 * Math.PI) / 1024));
  assert.ok(a[1024] - a[1023] < 0.15 * ((2 * Math.PI) / 1024));
});

test('screen radius', () => {
  assert.ok(Math.abs(screenRadiusPx(1, 10, 90, 1000) - 50) < 1e-9);
  assert.ok(Math.abs(screenRadiusPx(2, 10, 90, 1000) - 100) < 1e-9);
});
