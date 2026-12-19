import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLightHold } from '../src/scenarios/lightHold.js';
import { lmstHours, solAt } from '../src/astro/marsTime.js';
import { jdFromUTC } from '../src/astro/time.js';

const site = { lonDeg: 137.4417, landingJd: jdFromUTC(2012, 7, 6, 5, 17, 57) };
const SOL_S = 88775.244;
const DT = 1 / 60;
const fakeClock = (jd, speed) => ({ jd, speed, tick() { this.jd += (this.speed * DT) / 86400; } });
const near = (a, b, eps) => assert.ok(Math.abs(a - b) < eps, `${a} against ${b}`);

test('fast: the clock moves a whole sol at a time and stays at 15:00 local time', () => {
  const clock = fakeClock(site.landingJd + 100, 30 * SOL_S);
  const hold = createLightHold({ site });
  const start = clock.jd;
  const sols = new Set();
  for (let i = 1; i <= 100; i++) {
    clock.tick();
    hold.steer(clock);
    assert.ok(hold.holding);
    near(lmstHours(clock.jd, site.lonDeg), 15, 1e-6);
    near(hold.timeJd(clock.jd), start + (i * clock.speed * DT) / 86400, 1e-6);
    assert.equal(solAt(clock.jd, site), solAt(hold.timeJd(clock.jd), site));
    sols.add(solAt(clock.jd, site));
  }
  assert.ok(sols.size === 50 || sols.size === 51, `${sols.size} sols`); // half a sol a frame for a hundred frames
});

test('slow: the clock is left alone', () => {
  const clock = fakeClock(site.landingJd + 100, 600);
  const hold = createLightHold({ site });
  for (let i = 0; i < 50; i++) {
    clock.tick();
    const before = clock.jd;
    hold.steer(clock);
    assert.equal(clock.jd, before);
    assert.equal(hold.holding, false);
    assert.equal(hold.timeJd(clock.jd), clock.jd);
  }
});

test('before the landing the clock is left alone, however fast', () => {
  const clock = fakeClock(site.landingJd - 50, 30 * SOL_S);
  const hold = createLightHold({ site });
  clock.tick();
  const before = clock.jd;
  hold.steer(clock);
  assert.equal(clock.jd, before);
  assert.equal(hold.holding, false);
});

test('backwards: the held light stays at 15:00 and the running time goes back', () => {
  const clock = fakeClock(site.landingJd + 500, -20 * SOL_S);
  const hold = createLightHold({ site });
  let last = Infinity;
  for (let i = 0; i < 100; i++) {
    clock.tick();
    hold.steer(clock);
    near(lmstHours(clock.jd, site.lonDeg), 15, 1e-6);
    assert.ok(hold.timeJd(clock.jd) < last);
    last = hold.timeJd(clock.jd);
  }
  near(last, site.landingJd + 500 - (100 * 20 * SOL_S * DT) / 86400, 1e-6);
});

test('slowing down leaves the clock at the time that ran underneath', () => {
  const clock = fakeClock(site.landingJd + 100, 30 * SOL_S);
  const hold = createLightHold({ site });
  for (let i = 0; i < 10; i++) { clock.tick(); hold.steer(clock); }
  const ran = hold.timeJd(clock.jd);
  clock.speed = 60;
  clock.tick();
  hold.steer(clock);
  assert.equal(hold.holding, false);
  near(clock.jd, ran + (60 * DT) / 86400, 1e-9);
});

test('a jump resets the running time, told or not', () => {
  const clock = fakeClock(site.landingJd + 100, 30 * SOL_S);
  const hold = createLightHold({ site });
  for (let i = 0; i < 10; i++) { clock.tick(); hold.steer(clock); }
  clock.jd = site.landingJd + 2000; // a step
  hold.reset(clock.jd);
  clock.tick();
  hold.steer(clock);
  near(hold.timeJd(clock.jd), site.landingJd + 2000 + (clock.speed * DT) / 86400, 1e-6);
  clock.jd = site.landingJd + 3000; // Now, say: nobody tells
  clock.tick();
  hold.steer(clock);
  near(hold.timeJd(clock.jd), site.landingJd + 3000 + (clock.speed * DT) / 86400, 1e-6);
});
