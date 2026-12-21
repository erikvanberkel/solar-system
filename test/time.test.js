import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  jdFromDate, dateFromJd, centuriesSinceJ2000, SPEED_LADDER, stepSpeed, speedLabel, createClock,
  J2000_JD, MAX_FRAME_DT, DEFAULT_SPEED, MONTH_S, YEAR_S,
} from '../src/astro/time.js';

test('jd round trip', () => {
  const d = new Date(Date.UTC(2000, 0, 1, 12));
  assert.equal(jdFromDate(d), 2451545.0);
  assert.equal(dateFromJd(2451545.0).getTime(), d.getTime());
  assert.equal(J2000_JD, 2451545.0);
  assert.equal(centuriesSinceJ2000(2451545.0 + 36525), 1);
});

test('constants', () => {
  assert.equal(MAX_FRAME_DT, 0.25);
  assert.equal(DEFAULT_SPEED, 3600);
});

test('speed ladder', () => {
  assert.deepEqual(SPEED_LADDER, [
    -31557600, -2629800, -604800, -86400, -21600, -3600, -60, -1,
    1, 60, 3600, 21600, 86400, 604800, 2629800, 31557600,
  ]);
  assert.equal(stepSpeed(3600, 1), 21600);
  assert.equal(stepSpeed(1, -1), -1);
  assert.equal(stepSpeed(31557600, 1), 31557600);
  assert.equal(stepSpeed(-31557600, -1), -31557600);
});

test('speed labels', () => {
  assert.equal(speedLabel(3600), '1 hour/s');
  assert.equal(speedLabel(1), 'Real time');
  assert.equal(speedLabel(-86400), '−1 day/s');
  assert.equal(speedLabel(31557600), '1 year/s');
});

test('clock advances, pauses and clamps long frames', () => {
  const c = createClock({ jd: 2451545, speed: 86400 });
  c.tick(0.1);
  assert.ok(Math.abs(c.jd - 2451545.1) < 1e-9);
  c.tick(10); // clamped to 0.25 s
  assert.ok(Math.abs(c.jd - 2451545.35) < 1e-9);
  c.togglePause();
  c.tick(0.1);
  assert.ok(Math.abs(c.jd - 2451545.35) < 1e-9);
  c.togglePause();
  c.faster();
  assert.equal(c.speed, 604800);
  c.slower();
  c.slower();
  assert.equal(c.speed, 21600);
});

test('clock defaults and setNow', () => {
  const c = createClock({ jd: 2451545 });
  assert.equal(c.speed, DEFAULT_SPEED);
  assert.equal(c.paused, false);
  c.setNow(new Date(Date.UTC(2000, 0, 2, 12)));
  assert.equal(c.jd, 2451546);
});

test('speeds off the ladder get a plain label of their own', () => {
  assert.equal(speedLabel(20), '20 s/s');
  assert.equal(speedLabel(600), '10 min/s');
  assert.equal(speedLabel(-1800), '−30 min/s');
  assert.equal(speedLabel(7200), '2 hours/s');
  assert.equal(speedLabel(172800), '2 days/s');
  assert.equal(speedLabel(60), '1 min/s');
});

test('a pacer takes the speed buttons', () => {
  const c = createClock({ jd: 2451545, speed: 3600 });
  const steps = [];
  c.pacer = { step: (dir) => steps.push(dir) };
  c.faster();
  c.slower();
  assert.deepEqual(steps, [1, -1]);
  assert.equal(c.speed, 3600);
  c.pacer = null;
  c.faster();
  assert.equal(c.speed, 21600);
});

test('speeds off the ladder are named in months and years too', () => {
  assert.equal(speedLabel(4 * 604800), '4 weeks/s');
  assert.equal(speedLabel(2 * MONTH_S), '2 months/s');
  assert.equal(speedLabel(1.5 * MONTH_S), '1.5 months/s');
  assert.equal(speedLabel(4 * YEAR_S), '4 years/s');
  assert.equal(speedLabel(-16 * YEAR_S), '−16 years/s');
});
