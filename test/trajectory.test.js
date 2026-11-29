import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrack, minimize, keplerState, thinTrack } from '../src/astro/trajectory.js';
import { assertClose, len } from './helpers.js';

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

// An ellipse round the Sun like Parker's last orbit: 0.0459 AU at its closest, 0.73 AU at its farthest.
const MU = 1.32712440018e11;
const RP = 6.866e6, RA = 1.092e8;
const A = (RP + RA) / 2, E = (RA - RP) / (RA + RP);
const PERIOD_S = 2 * Math.PI * Math.sqrt(A ** 3 / MU);
const VP = Math.sqrt(MU * (2 / RP - 1 / A));

test('keplerState comes back to the start after one orbit, and is at the far end half-way', () => {
  const p0 = [RP, 0, 0], v0 = [0, VP * Math.cos(0.06), VP * Math.sin(0.06)]; // tilted a little out of the plane
  const back = keplerState(p0, v0, PERIOD_S, MU);
  assertClose(back.p, p0, 1);
  assertClose(back.v, v0, 1e-6);
  const half = keplerState(p0, v0, PERIOD_S / 2, MU);
  assert.ok(Math.abs(len(half.p) - RA) < 1, `${len(half.p)} km at half an orbit`);
  assert.ok(half.p[0] < 0, 'on the far side');
});

test('keplerState keeps energy and angular momentum from any starting point', () => {
  const start = keplerState([RP, 0, 0], [0, VP, 0], 0.3 * PERIOD_S, MU);
  const energy = (s) => (len(s.v) ** 2) / 2 - MU / len(s.p);
  const h = (s) => s.p[0] * s.v[1] - s.p[1] * s.v[0];
  for (const f of [0.01, 0.2, 0.5, 0.77]) {
    const s = keplerState(start.p, start.v, f * PERIOD_S, MU);
    assert.ok(Math.abs(energy(s) / energy(start) - 1) < 1e-9, `energy at ${f}`);
    assert.ok(Math.abs(h(s) / h(start) - 1) < 1e-9, `angular momentum at ${f}`);
  }
});

test('given orbitMu, a track carries on round its last orbit after its last sample', () => {
  const ellipse = (jd) => {
    const s = keplerState([RP, 0, 0], [0, VP, 0], jd * 86400, MU);
    return [jd, ...s.p, ...s.v];
  };
  const rows = [];
  for (let d = 0; d <= 20; d++) rows.push(...ellipse(d));
  const orbiting = createTrack(rows, { orbitMu: MU });
  const later = 20 + (3 * PERIOD_S) / 86400 + 11;
  assertClose(orbiting.at(later), ellipse(later).slice(1, 4), 50);
});

test('thinTrack keeps only the samples needed to follow the curve, and the ends', () => {
  const dense = [];
  for (let i = 0; i <= 12 * 24; i++) dense.push(...circle(i / (24 * 24))); // every 2.5 minutes for half a day
  const thin = thinTrack(dense, { tolerance: () => 1, maxAngleDeg: 30 });
  const count = thin.length / 7;
  assert.ok(count < 20, `${count} samples kept of ${dense.length / 7}`);
  assert.equal(thin[0], 0);
  assert.equal(thin[thin.length - 7], 0.5);
  const kept = createTrack(thin);
  for (let i = 0; i < dense.length; i += 7) assertClose(kept.at(dense[i]), dense.slice(i + 1, i + 4), 1);
  const times = [];
  for (let i = 0; i < thin.length; i += 7) times.push(thin[i]);
  for (let i = 1; i < times.length; i++) assert.ok((times[i] - times[i - 1]) * 360 <= 30 + 1e-9, `step ${i} turns more than 30°`);
});

test('minimize finds the time of closest approach', () => {
  // Distance to a point at (0, 2R): closest a quarter turn in.
  const d = (jd) => Math.hypot(track.at(jd)[0], track.at(jd)[1] - 2 * R);
  assert.ok(Math.abs(minimize(d, 0.1, 0.4) - 0.25) < 1e-5);
});
