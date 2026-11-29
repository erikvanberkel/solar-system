import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepInView, viewConeRadians, lookKeepingInView } from '../src/camera/framing.js';
import { angleDeg, unit, len } from './helpers.js';

const DEG = Math.PI / 180;
const AHEAD = [0, 0, 1];
const at = (deg) => [Math.sin(deg * DEG), 0, Math.cos(deg * DEG)]; // deg off ahead, to the side

test('a target already in the picture leaves the view looking ahead', () => {
  assert.deepEqual(keepInView(AHEAD, at(10), 15 * DEG), AHEAD);
});

test('a target outside the picture turns the view just far enough to hold it at the edge', () => {
  for (const off of [20, 60, 120, 170]) {
    const look = keepInView(AHEAD, at(off), 15 * DEG);
    assert.ok(Math.abs(len(look) - 1) < 1e-12);
    assert.ok(Math.abs(angleDeg(look, at(off)) - 15) < 1e-9, `target at ${off}°: ${angleDeg(look, at(off))}° from the centre`);
    assert.ok(Math.abs(angleDeg(look, AHEAD) - (off - 15)) < 1e-9, `turned ${angleDeg(look, AHEAD)}° for a target at ${off}°`);
  }
});

test('a target straight behind still ends up at the edge of the picture', () => {
  const look = keepInView(AHEAD, [0, 0, -1], 15 * DEG);
  assert.ok(Math.abs(angleDeg(look, [0, 0, -1]) - 15) < 1e-9);
});

test('the view turns without jumps as the target swings round', () => {
  // The view may turn a little faster than the target moves, never in a leap. (Right
  // behind, which way round to turn flips over; a stop that has been passed only
  // creeps toward straight behind, it never crosses it.)
  let prev = keepInView(AHEAD, at(0), 15 * DEG);
  for (let off = 0.5; off <= 170; off += 0.5) {
    const look = keepInView(AHEAD, unit([Math.sin(off * DEG), 0.1, Math.cos(off * DEG)]), 15 * DEG);
    assert.ok(angleDeg(look, prev) < 1.5, `jumps ${angleDeg(look, prev)}° at ${off}°`);
    prev = look;
  }
});

test('the cone that fits the picture is set by its narrower side', () => {
  assert.ok(Math.abs(viewConeRadians(45, 1.6) - 22.5 * DEG) < 1e-12); // landscape: half the vertical angle
  const tall = viewConeRadians(45, 0.5);
  assert.ok(Math.abs(Math.tan(tall) - 0.5 * Math.tan(22.5 * DEG)) < 1e-12); // portrait: half the horizontal angle
});

test('lookKeepingInView keeps the target three-quarters of the way out, and follows a zoomed lens', () => {
  for (const fov of [45, 15]) {
    const look = lookKeepingInView(AHEAD, at(90), { fov, aspect: 1.5 });
    assert.ok(Math.abs(angleDeg(look, at(90)) - 0.75 * (fov / 2)) < 1e-9, `fov ${fov}`);
  }
});
