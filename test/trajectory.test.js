import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrack, minimize, keplerState, thinTrack } from '../src/astro/trajectory.js';
import { assertClose, angleDeg, len } from './helpers.js';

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

// An orbit round Mercury like MESSENGER's first: 200 km above the surface at its closest, 15,200 km at its farthest.
const MERCURY_MU = 22031.87;
const LOW = 2640, HIGH = 17640;
const ORBIT_A = (LOW + HIGH) / 2;
const ORBIT_S = 2 * Math.PI * Math.sqrt(ORBIT_A ** 3 / MERCURY_MU);
const HIGH_SPEED = Math.sqrt(MERCURY_MU * (2 / HIGH - 1 / ORBIT_A));
/** A sample at the far end of each of the first `orbits` orbits, the orbit turning by `turnDeg` each time round. */
function farEnds(orbits, turnDeg = 0) {
  const rows = [];
  for (let k = 0; k <= orbits; k++) {
    const a = (k * turnDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    rows.push((k * ORBIT_S) / 86400, HIGH * c, HIGH * s, 0, -HIGH_SPEED * s, HIGH_SPEED * c, 0);
  }
  return rows;
}

test('given arcMu, a track sampled once an orbit follows the orbit between its samples', () => {
  const orbiting = createTrack(farEnds(3), { arcMu: MERCURY_MU });
  // Half an orbit after a sample it is at its closest, on the other side of the planet.
  const closest = orbiting.state((1.5 * ORBIT_S) / 86400);
  assertClose(closest.p, [-LOW, 0, 0], 1e-3);
  assert.ok(Math.abs(len(closest.v) - Math.sqrt(MERCURY_MU * (2 / LOW - 1 / ORBIT_A))) < 1e-6, `${len(closest.v)} km/s at its closest`);
  // A quarter of the time round it is still far out, and falling.
  const quarter = orbiting.state((0.25 * ORBIT_S) / 86400);
  assert.ok(len(quarter.p) > 13000 && len(quarter.p) < HIGH, `${len(quarter.p)} km a quarter of the time round`);
  assert.ok(quarter.p[0] * quarter.v[0] + quarter.p[1] * quarter.v[1] < 0, 'falling toward the planet');
});

test('where the orbit has changed between two samples, the track still passes through both, smoothly', () => {
  const rows = farEnds(3, 2); // the orbit turns 2° each time round, as if nudged
  const turning = createTrack(rows, { arcMu: MERCURY_MU });
  for (let k = 0; k <= 3; k++) {
    const jd = rows[7 * k];
    const just = k === 0 ? jd + 1e-9 : jd - 1e-9; // inside the track's span
    assertClose(turning.state(just).p, rows.slice(7 * k + 1, 7 * k + 4), 1e-3);
    assertClose(turning.state(just).v, rows.slice(7 * k + 4, 7 * k + 7), 1e-6);
  }
  // Its speed is the rate its place changes at, all the way round.
  const eps = 0.01 / 86400;
  for (const f of [0.1, 0.45, 0.5, 0.9, 1.3, 2.52]) {
    const jd = (f * ORBIT_S) / 86400;
    const before = turning.at(jd - eps), after = turning.at(jd + eps);
    assertClose(turning.state(jd).v, [0, 1, 2].map((i) => (after[i] - before[i]) / 0.02), 1e-4, `at ${f} orbits`);
  }
});

test('arcMu leaves a flyby as it was: samples not on a closed orbit are joined by the curve', () => {
  // Past the planet at 6 km/s, far above escape speed.
  const flyby = [];
  for (let i = -4; i <= 4; i++) flyby.push(i / 144, 6 * 600 * i, 3000 + 2 * i * i, 0, 6, (4 * i) / 600, 0);
  const plain = createTrack(flyby), given = createTrack(flyby, { arcMu: MERCURY_MU });
  for (const jd of [-0.02, -0.0031, 0.0005, 0.011]) assert.deepEqual(given.state(jd), plain.state(jd));
  assert.deepEqual(given.times, plain.times);
});

test('a track that follows orbits gives the times to draw each orbit through', () => {
  const rows = farEnds(3);
  const orbiting = createTrack(rows, { arcMu: MERCURY_MU });
  const { times } = orbiting;
  for (let k = 0; k <= 3; k++) assert.ok(times.includes(rows[7 * k]), `sample ${k} is among them`);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], 'in order');
  // No more than 30° apart as seen from the planet, so a line through them reads as the orbit ...
  for (let i = 1; i < times.length; i++) {
    const turn = angleDeg(orbiting.at(times[i - 1]), orbiting.at(times[i]));
    assert.ok(turn < 30.01, `${turn}° between drawn points ${i - 1} and ${i}`);
  }
  // ... and no more of them than that takes: twelve an orbit.
  assert.ok(times.length >= 36 && times.length <= 40, `${times.length} times for three orbits`);
});

test('given arcMu, thinTrack keeps a sample or two an orbit of a track in orbit', () => {
  // Four orbits sampled every ten minutes, the orbit slowly turning in its plane (0.02° a turn: 6 km at the far end).
  const turnRate = ((0.02 * Math.PI) / 180) / ORBIT_S; // rad/s
  const dense = [];
  for (let t = 0; t <= 4 * ORBIT_S; t += 600) {
    const s = keplerState([HIGH, 0, 0], [0, HIGH_SPEED, 0], t, MERCURY_MU);
    const c = Math.cos(turnRate * t), sn = Math.sin(turnRate * t);
    const p = [c * s.p[0] - sn * s.p[1], sn * s.p[0] + c * s.p[1], 0];
    dense.push(t / 86400, ...p, c * s.v[0] - sn * s.v[1] - turnRate * p[1], sn * s.v[0] + c * s.v[1] + turnRate * p[0], 0);
  }
  // The angle between neighbours is for the cubic curves: samples joined by an orbit may lie anywhere on it.
  const options = { tolerance: () => 1, maxAngleDeg: 30 };
  const thin = thinTrack(dense, { ...options, arcMu: MERCURY_MU });
  const count = thin.length / 7;
  assert.ok(count <= 13, `${count} samples kept of ${dense.length / 7} for four orbits`);
  const kept = createTrack(thin, { arcMu: MERCURY_MU });
  for (let i = 0; i < dense.length; i += 7) assertClose(kept.at(dense[i]), dense.slice(i + 1, i + 4), 1);
  // Joined by cubic curves it would take several times as many.
  assert.ok(thinTrack(dense, options).length / 7 > 4 * count);
});
