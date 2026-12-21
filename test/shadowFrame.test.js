import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowFrame } from '../src/scene/shadowFrame.js';
import { dot, len, assertClose } from './helpers.js';

/** A point through a column-major 4×4 matrix. */
const through = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);

const CENTRE = [3, -2, 5];
const TO_SUN = [2, 1, -0.5];
const RADIUS = 0.25;

test('shadowFrame: the middle of the sphere is the middle of the picture, half way in depth', () => {
  const { matrix } = shadowFrame(CENTRE, TO_SUN, RADIUS);
  assertClose(through(matrix, CENTRE), [0.5, 0.5, 0.5], 1e-12);
});

test('shadowFrame: depth runs from 0 on the Sun\'s side of the sphere to 1 on the far side', () => {
  const { matrix, z } = shadowFrame(CENTRE, TO_SUN, RADIUS);
  assertClose(z, TO_SUN.map((c) => c / len(TO_SUN)), 1e-12);
  const along = (f) => CENTRE.map((c, k) => c + f * RADIUS * z[k]);
  assertClose(through(matrix, along(1)), [0.5, 0.5, 0], 1e-12);
  assertClose(through(matrix, along(-1)), [0.5, 0.5, 1], 1e-12);
  // A point farther from the Sun than the sphere keeps its place in the picture, deeper than 1.
  assertClose(through(matrix, along(-3)), [0.5, 0.5, 2], 1e-12);
});

test('shadowFrame: the sphere just fills the picture, along axes square to the sunlight', () => {
  const { matrix, x, y, z } = shadowFrame(CENTRE, TO_SUN, RADIUS);
  for (const axis of [x, y, z]) assert.ok(Math.abs(len(axis) - 1) < 1e-12);
  assert.ok(Math.abs(dot(x, y)) < 1e-12 && Math.abs(dot(x, z)) < 1e-12 && Math.abs(dot(y, z)) < 1e-12);
  // Right-handed, as a camera's axes are: x across, y up, z toward the eye.
  assertClose([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], z, 1e-12);
  const out = (axis, f) => CENTRE.map((c, k) => c + f * RADIUS * axis[k]);
  assertClose(through(matrix, out(x, 1)), [1, 0.5, 0.5], 1e-12);
  assertClose(through(matrix, out(x, -1)), [0, 0.5, 0.5], 1e-12);
  assertClose(through(matrix, out(y, 1)), [0.5, 1, 0.5], 1e-12);
});

test('shadowFrame: the eye stands on the sphere, toward the Sun', () => {
  const { eye, z } = shadowFrame(CENTRE, TO_SUN, RADIUS);
  assertClose(eye, CENTRE.map((c, k) => c + RADIUS * z[k]), 1e-12);
});

test('shadowFrame: sunlight straight along any axis still gives a frame', () => {
  for (const toSun of [[1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]) {
    const { matrix, x, y } = shadowFrame([0, 0, 0], toSun, 2);
    assert.ok(Math.abs(len(x) - 1) < 1e-12 && Math.abs(len(y) - 1) < 1e-12, `${toSun}`);
    assert.ok(matrix.every(Number.isFinite));
  }
});
