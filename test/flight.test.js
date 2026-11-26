import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  easeInOutCubic, flightDuration, flightDistance, slerpDir, arrivalDirection,
  createFlight, advanceFlight, sampleFlight,
} from '../src/camera/flight.js';
import { isClick } from '../src/camera/input.js';
import { assertClose, angleDeg } from './helpers.js';

const from = { originKm: [0, 0, 0], distanceKm: 20000, dir: [1, 0, 0] };
const target = [1e8, 0, 0];
const run = (f, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.1) advanceFlight(f, Math.min(0.1, seconds - t)); };
const make = (sep = 1e8) => createFlight({ from, toDistanceKm: 10000, toDir: [0, 0, 1], separationKm: sep });

test('starts exactly at the start state', () => {
  const f = make();
  const s = sampleFlight(f, target);
  assert.deepEqual(s.originKm, [0, 0, 0]);
  assert.equal(s.distanceKm, 20000);
  assertClose(s.dir, [1, 0, 0], 1e-12);
  assert.equal(s.done, false);
});

test('ends exactly at the target', () => {
  const f = make();
  for (let k = 0; k < 100; k++) advanceFlight(f, 0.1);
  const s = sampleFlight(f, target);
  assertClose(s.originKm, target, 1e-6);
  assert.ok(Math.abs(s.distanceKm - 10000) < 1e-6);
  assertClose(s.dir, [0, 0, 1], 1e-12);
  assert.equal(s.done, true);
});

test('rises to see both bodies on long hops', () => {
  const f = make(1e8);
  run(f, f.duration / 2);
  assert.ok(sampleFlight(f, target).distanceKm > 2e6);
});

test('no rise on short hops', () => {
  const f = make(5000);
  run(f, f.duration / 2);
  const d = sampleFlight(f, [5000, 0, 0]).distanceKm;
  assert.ok(d > 10000 && d < 20000, `d=${d}`);
});

test('re-targeting mid-flight is continuous', () => {
  const a = make();
  run(a, a.duration / 2);
  const s = sampleFlight(a, target);
  const b = createFlight({ from: s, toDistanceKm: 5000, toDir: [0, 1, 0], separationKm: 3e8 });
  const s2 = sampleFlight(b, [0, 3e8, 0]);
  assertClose(s2.originKm, s.originKm, 1e-9);
  assert.ok(Math.abs(s2.distanceKm - s.distanceKm) < 1e-9 * s.distanceKm);
  assertClose(s2.dir, s.dir, 1e-9);
});

test('dt is clamped', () => {
  const f = make();
  advanceFlight(f, 10);
  assert.equal(f.elapsed, 0.25);
});

test('duration clamps', () => {
  assert.equal(flightDuration(1e3, 1e4, 1e4), 2);
  assert.equal(flightDuration(4.3e9, 1e5, 8.7e4), 4.5);
  const mid = flightDuration(1e6, 1e4, 1e4);
  assert.ok(mid > 2 && mid < 4.5);
});

test('flight distance endpoints', () => {
  assert.ok(Math.abs(flightDistance(0, 100, 50, 1e9) - 100) < 1e-9);
  assert.ok(Math.abs(flightDistance(1, 100, 50, 1e9) - 50) < 1e-9);
  assert.ok(Math.abs(easeInOutCubic(0)) < 1e-12 && Math.abs(easeInOutCubic(1) - 1) < 1e-12);
  assert.equal(easeInOutCubic(0.5), 0.5);
});

test('slerp stays unit and handles opposite vectors', () => {
  const m = slerpDir([1, 0, 0], [0, 0, 1], 0.5);
  assert.ok(Math.abs(Math.hypot(...m) - 1) < 1e-12);
  assert.ok(Math.abs(angleDeg(m, [1, 0, 0]) - 45) < 1e-9);
  const o = slerpDir([1, 0, 0], [-1, 0, 0], 0.5);
  assert.ok(Math.abs(Math.hypot(...o) - 1) < 1e-12);
  assert.ok(Math.abs(angleDeg(o, [1, 0, 0]) - 90) < 1e-9);
});

test('arrival direction is 35° off the Sun line, 15° up', () => {
  const sun = [0.6, 0, -0.8];
  const d = arrivalDirection(sun);
  const a = angleDeg(d, sun);
  assert.ok(a >= 35 && a <= 40, `angle ${a}`);
  assert.ok(Math.abs((Math.asin(d[1]) * 180) / Math.PI - 15) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-12);
});

test('isClick threshold', () => {
  assert.equal(isClick({ x: 0, y: 0 }, { x: 2, y: 2 }), true);
  assert.equal(isClick({ x: 0, y: 0 }, { x: 3, y: 4 }), false);
});
