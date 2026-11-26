import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyOrientation, moonOrientation, sceneBasis } from '../src/astro/rotation.js';
import { equToEcl } from '../src/astro/frames.js';
import { heliocentricPositions, PLANET_IDS } from '../src/astro/ephemeris.js';
import { jdFromDate } from '../src/astro/time.js';
import { assertClose, dot, sub, unit, angleDeg } from './helpers.js';

const J2000 = 2451545.0;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

test('earth pole at J2000 is the celestial pole', () => {
  const { pole } = bodyOrientation('earth', J2000);
  assertClose(pole, equToEcl([0, 0, 1]), 1e-6);
});

test('Greenwich faces the Sun at J2000 noon', () => {
  const { pole, meridian } = bodyOrientation('earth', J2000);
  const pos = heliocentricPositions(J2000);
  const toSun = unit(sub(pos.sun, pos.earth));
  const d = dot(toSun, pole);
  const projected = [toSun[0] - d * pole[0], toSun[1] - d * pole[1], toSun[2] - d * pole[2]];
  const a = angleDeg(projected, meridian);
  assert.ok(a < 3, `Greenwich is ${a.toFixed(2)}° from the Sun`);
});

test('northern summer at June solstice 2026', () => {
  const jd = jdFromDate(new Date(Date.UTC(2026, 5, 21, 8, 24)));
  const { pole } = bodyOrientation('earth', jd);
  const pos = heliocentricPositions(jd);
  const toSun = unit(sub(pos.sun, pos.earth));
  const s = dot(pole, toSun);
  assert.ok(Math.abs(s - Math.sin((23.44 * Math.PI) / 180)) < 0.01, `dot=${s}`);
});

test('uranus and venus poles', () => {
  const u = bodyOrientation('uranus', J2000).pole;
  assert.ok(Math.abs(u[2] - 0.134) < 0.01, `uranus pole z=${u[2]}`);
  const v = bodyOrientation('venus', J2000).pole;
  assert.ok(v[2] > 0.99, `venus pole z=${v[2]}`);
});

test('bases are orthonormal and right-handed', () => {
  for (const id of ['sun', ...PLANET_IDS]) {
    for (const jd of [J2000, 2461041.5]) {
      const o = bodyOrientation(id, jd);
      assert.ok(Math.abs(dot(o.pole, o.meridian)) < 1e-9, `${id} not orthogonal`);
      assert.ok(Math.abs(Math.hypot(...o.pole) - 1) < 1e-9, `${id} pole not unit`);
      assert.ok(Math.abs(Math.hypot(...o.meridian) - 1) < 1e-9, `${id} meridian not unit`);
      const { x, y, z } = sceneBasis(o);
      const det = dot(cross(x, y), z);
      assert.ok(Math.abs(det - 1) < 1e-9, `${id} det=${det}`);
    }
  }
});

test('scene basis maps pole to local +Y and meridian to local +X', () => {
  const o = bodyOrientation('earth', J2000);
  const { x, y } = sceneBasis(o);
  // scene frame = [x, z, -y] of ecliptic
  assertClose(y, [o.pole[0], o.pole[2], -o.pole[1]], 1e-12);
  assertClose(x, [o.meridian[0], o.meridian[2], -o.meridian[1]], 1e-12);
});

test('moon meridian faces Earth', () => {
  const { pole, meridian } = moonOrientation([1e5, 3e5, 2e4]);
  assertClose(pole, [0, 0, 1], 1e-12);
  assertClose(meridian, unit([-1e5, -3e5, 0]), 1e-12);
});
