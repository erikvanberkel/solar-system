import test from 'node:test';
import assert from 'node:assert/strict';
import { jdFromUTC } from '../src/astro/time.js';
import { solAt, jdOfSol, lmstHours, heldJd } from '../src/astro/marsTime.js';

const SOL_DAYS = 1.0274912517;
// Horizons: landing 05:17:56 UTC (spacecraft time)
const site = { lonDeg: 137.4417, landingJd: jdFromUTC(2012, 7, 6, 5, 17, 57) };

test('Curiosity landed on its sol 0 at about 3 p.m. local time', () => {
  assert.equal(solAt(site.landingJd, site), 0);
  assert.ok(Math.abs(lmstHours(site.landingJd, site.lonDeg) - 15.05) < 0.1);
});

test('sols and local times convert both ways', () => {
  for (const sol of [0, 1, 1000, 5093]) {
    for (const hours of [0.5, 13, 23.5]) {
      const jd = jdOfSol(sol, hours, site);
      assert.equal(solAt(jd, site), sol);
      assert.ok(Math.abs(lmstHours(jd, site.lonDeg) - hours) < 1e-6);
    }
  }
});

test('a sol lasts 1.0275 days', () => {
  for (const sol of [0, 500, 1000, 4000]) {
    const d = jdOfSol(sol + 1, 13, site) - jdOfSol(sol, 13, site);
    assert.ok(Math.abs(d - SOL_DAYS) < 1e-9, `${sol}: ${d}`);
  }
});

test("Curiosity's sol 1000 fell on 30–31 May 2015 UTC", () => {
  const jd = jdOfSol(1000, 13, site);
  assert.ok(jd >= jdFromUTC(2015, 4, 30) && jd <= jdFromUTC(2015, 4, 31, 12));
});

test('heldJd keeps the sol and sets the hour', () => {
  const x = jdOfSol(250, 4, site) + 0.1;
  const h = heldJd(x, site, 13);
  assert.equal(solAt(h, site), solAt(x, site));
  assert.ok(Math.abs(lmstHours(h, site.lonDeg) - 13) < 1e-6);
  assert.ok(Math.abs(heldJd(h, site, 13) - h) < 1e-9);
});
