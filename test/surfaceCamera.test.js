import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surfaceWeight, liftAboveGround } from '../src/camera/surface.js';
import { pushOutside } from '../src/camera/flight.js';
import { cameraDistanceAfterScaleStep, systemExtentKm } from '../src/scale.js';
import { len } from './helpers.js';

const MARS_KM = 3396.2;

test('surface weight: 1 near Mars, 0 far out, falls steadily between', () => {
  assert.equal(surfaceWeight(0.05, MARS_KM), 1);
  assert.equal(surfaceWeight(2 * MARS_KM, MARS_KM), 1);
  assert.equal(surfaceWeight(6 * MARS_KM, MARS_KM), 0);
  assert.equal(surfaceWeight(1e9, MARS_KM), 0);
  let last = 1;
  for (let d = 2 * MARS_KM; d <= 6 * MARS_KM; d += 500) {
    const w = surfaceWeight(d, MARS_KM);
    assert.ok(w <= last && w >= 0, `at ${d} km`);
    last = w;
  }
});

test('the camera is lifted over a slope, not through it', () => {
  const up = [0, 1, 0];
  const slope = (offset) => 0.5 * offset[0]; // the ground climbs toward +x
  // Out over the rising ground, level with the focus: under the slope, so it is lifted clear.
  const lifted = liftAboveGround([0.1, 0, 0], up, slope, 0.004);
  assert.ok(Math.abs(lifted[1] - 0.054) < 1e-12);
  assert.equal(lifted[0], 0.1);
  // Already above: left exactly where it is.
  assert.deepEqual(liftAboveGround([0.1, 0.2, 0.03], up, slope, 0.004), [0.1, 0.2, 0.03]);
  // Along a tilted up as well.
  const tilted = [0.6, 0.8, 0];
  const p = liftAboveGround([0, -0.01, 0.02], tilted, () => 0, 0.004);
  assert.ok(Math.abs(p[0] * tilted[0] + p[1] * tilted[1] + p[2] * tilted[2] - 0.004) < 1e-12);
});

test('a camera beside the rover stays beside it when the scale switches', () => {
  const next = cameraDistanceAfterScaleStep({
    distanceKm: 0.05, focusRadiusBefore: 0.002, focusRadiusAfter: 0.002, extentBefore: systemExtentKm(0), extentAfter: systemExtentKm(0.01),
  });
  assert.ok(Math.abs(next - 0.05) < 1e-9);
});

test('a flight can reach a target on a crater floor 4.5 km below the drawn surface', () => {
  const mars = [{ centerKm: [0, 0, 0], radiusKm: MARS_KM }];
  const target = [3391.7, 0, 0];
  // Just above the target: left where it is.
  assert.deepEqual(pushOutside([3391.75, 0.01, 0], mars, 1.1, target), [3391.75, 0.01, 0]);
  // Below it: lifted to the target's own distance from the centre, no further.
  assert.ok(Math.abs(len(pushOutside([3380, 0, 0], mars, 1.1, target)) - 3391.7) < 1e-9);
  // A target deep inside is not reached: the usual margin holds.
  assert.ok(Math.abs(len(pushOutside([3000, 0, 0], mars, 1.1, [3000, 0, 0])) - 1.1 * MARS_KM) < 1e-9);
});
