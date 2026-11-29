import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrack, minimize } from '../src/astro/trajectory.js';
import { assertClose } from './helpers.js';

// A body circling the origin once a day at 100,000 km, sampled every 15°.
const R = 100000, W = (2 * Math.PI) / 86400; // rad/s
const circle = (jd) => {
  const a = W * jd * 86400;
  return [jd, R * Math.cos(a), R * Math.sin(a), 0, -R * W * Math.sin(a), R * W * Math.cos(a), 0];
};
const rows = [];
for (let i = 0; i <= 12; i++) rows.push(...circle(i / 24));
const track = createTrack(rows);

test('a track passes through its samples', () => {
  assertClose(track.at(3 / 24), circle(3 / 24).slice(1, 4), 1e-6);
});

test('between samples the curve follows the true path, not the chord', () => {
  // The chord midpoint of a 15° arc is 856 km inside the circle.
  const want = circle(3.5 / 24);
  assertClose(track.at(3.5 / 24), want.slice(1, 4), 1);
  assertClose(track.state(3.5 / 24).v, want.slice(4, 7), 1e-3);
});

test('samples may be unevenly spaced', () => {
  const uneven = createTrack([...circle(0), ...circle(0.01), ...circle(0.04), ...circle(0.05)]);
  assertClose(uneven.at(0.03), circle(0.03).slice(1, 4), 1);
});

test('before its first sample a track holds still', () => {
  const s = track.state(-5);
  assertClose(s.p, [R, 0, 0], 1e-9);
  assertClose(s.v, [0, 0, 0], 0);
});

test('after its last sample a track coasts in a straight line', () => {
  // The last sample is half a turn in: at (−R, 0) moving in −y at R·W km/s.
  const s = track.state(0.5 + 1);
  assertClose(s.p, [-R, -R * W * 86400, 0], 1e-3);
  assertClose(s.v, [0, -R * W, 0], 1e-9);
});

test('a track reports its span and sample times', () => {
  assert.equal(track.start, 0);
  assert.equal(track.end, 0.5);
  assert.equal(track.count, 13);
  assert.equal(track.times[2], 2 / 24);
});

test('minimize finds the time of closest approach', () => {
  // Distance to a point at (0, 2R): closest a quarter turn in.
  const d = (jd) => Math.hypot(track.at(jd)[0], track.at(jd)[1] - 2 * R);
  assert.ok(Math.abs(minimize(d, 0.1, 0.4) - 0.25) < 1e-5);
});
