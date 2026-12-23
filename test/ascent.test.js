import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ASCENT, ROCKET_M, STAND_M, VOYAGER_1_LIFTOFF_JD, ascentAt, boosterFall, burning, overGround, rocketFootAt, rocketMiddleAt,
} from '../src/astro/ascent.js';
import { EDWARDS, PAD_39B, PAD_41, clearOfGround, heightKm, siteToScene } from '../src/astro/launchSite.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { eclToScene } from '../src/astro/frames.js';
import { dateFromJd } from '../src/astro/time.js';
import { cross, dot, len, unit } from '../src/astro/vec3.js';
import { assertClose } from './helpers.js';

const near = (a, b, tol) => assertClose([a], [b], tol); // the helper compares lists

test('the rocket stands on the pad, then climbs without a break, tipping east', () => {
  assert.equal(ascentAt(-3).heightKm, 0);
  assert.equal(ascentAt(0).heightKm, 0);
  let before = ascentAt(0);
  for (let s = 1; s < ASCENT.end; s++) {
    const now = ascentAt(s);
    assert.ok(now.heightKm > before.heightKm && now.downrangeKm >= before.downrangeKm && now.lean >= before.lean, `at ${s} s`);
    before = now;
  }
});

test('it clears its own height in some six seconds, as a heavy rocket does', () => {
  assert.ok(ascentAt(3).heightKm < 0.049);
  assert.ok(ascentAt(8).heightKm > 0.1 && ascentAt(8).heightKm < 0.4);
});

test('the boosters go where they usually did: some 45 km up at well over a km a second', () => {
  const at = ascentAt(ASCENT.boosterSeparation);
  assert.ok(at.heightKm > 38 && at.heightKm < 56, `${at.heightKm} km`);
  assert.ok(at.speedKmS > 1.1 && at.speedKmS < 1.9, `${at.speedKmS} km/s`);
});

test('only the boosters burn at lift-off; the core lights just before they go', () => {
  assert.deepEqual(burning(5), { boosters: 1, core: 0 });
  assert.equal(burning(ASCENT.coreIgnition).core, 0);
  assert.ok(burning(ASCENT.boosterSeparation).core === 1 && burning(ASCENT.boosterSeparation).boosters === 0);
});

test('a booster stays on until it is let go, then falls outward and back', () => {
  assert.deepEqual(boosterFall(ASCENT.boosterSeparation), { out: 0, back: 0, tumble: 0 });
  const later = boosterFall(ASCENT.boosterSeparation + 8);
  assert.ok(later.out > 20 && later.back > 100 && later.tumble > 0.3);
});

test('far downrange the ground has curved away under the rocket', () => {
  const [x, y] = overGround(50, 100);
  near(x, 100.8, 0.1);
  near(y, 49.2, 0.05);
});

test('the site is where the globe has Cape Canaveral, its axes square, the morning Sun low in the east at lift-off', () => {
  assert.equal(dateFromJd(VOYAGER_1_LIFTOFF_JD).toISOString().slice(0, 19), '1977-09-05T12:56:01');
  const f = PAD_41.frame(VOYAGER_1_LIFTOFF_JD);
  for (const [a, b] of [[f.x, f.y], [f.y, f.z], [f.z, f.x]]) near(dot(a, b), 0, 1e-9);
  cross(f.x, f.y).forEach((c, k) => near(c, f.z[k], 1e-9));
  near(len(f.offsetKm), 6373, 3);
  const sun = unit(eclToScene(heliocentricPositions(VOYAGER_1_LIFTOFF_JD).earth.map((x) => -x)));
  near((Math.asin(dot(sun, f.y)) * 180) / Math.PI, 23.8, 0.5);
  assert.ok(dot(sun, f.x) > 0.85, 'in the east');
});

test('places round the site lie where a map has them', () => {
  PAD_41.fromSiteKm(PAD_41.lat, PAD_41.lon).forEach((c) => near(c, 0, 1e-9));
  const [e, u, s] = PAD_41.fromSiteKm(PAD_41.lat + 1, PAD_41.lon + 1);
  near(e, 97, 2); // a degree east
  near(s, -111, 2); // a degree north
  near(u, -1.7, 0.2); // and over the horizon a little
});

test('each picture of the ground lies within the next, and has the site in it', () => {
  for (const site of [PAD_41, PAD_39B, EDWARDS]) {
    const { region, around, near } = site.ground;
    for (const [inner, outer] of [[near, around], [around, region]]) {
      assert.ok(inner.bounds.west > outer.bounds.west && inner.bounds.east < outer.bounds.east);
      assert.ok(inner.bounds.south > outer.bounds.south && inner.bounds.north < outer.bounds.north);
    }
    for (const { bounds: b } of [region, around, near]) assert.ok(site.lon > b.west && site.lon < b.east && site.lat > b.south && site.lat < b.north);
  }
});

test('the shuttle’s pad is five km up the coast from the Titan’s', () => {
  const [e, , s] = PAD_41.fromSiteKm(PAD_39B.lat, PAD_39B.lon);
  assert.ok(e < -3 && e > -4.5 && s < -4 && s > -5.5, `${e} km east, ${-s} km north`);
});

test('the rocket stands upright on its stand, and in the climb its middle stays half its length from its foot', () => {
  assertClose(rocketMiddleAt(0), [0, STAND_M + ROCKET_M / 2, 0], 1e-9);
  for (const s of [5, 60, 122, 190]) {
    const foot = rocketFootAt(s), [x, y, z] = rocketMiddleAt(s);
    near(Math.hypot(x - foot.x, y - foot.y, z), ROCKET_M / 2, 1e-6);
  }
  assert.ok(rocketMiddleAt(122)[0] > rocketFootAt(122).x, 'leaning east');
});

test('places by the pad keep their distances in the scene, and the camera is lifted out of the ground', () => {
  const frame = PAD_41.frame(VOYAGER_1_LIFTOFF_JD);
  near(len(siteToScene(frame, [300, 400, 1200])), 1.3, 1e-9);
  near(heightKm(frame, siteToScene(frame, [0, 25, 0])), 0.025, 1e-6);
  // 100 km off the ground has curved 785 m away under the level line.
  near(heightKm(frame, siteToScene(frame, [100_000, 0, 0])), 0.785, 0.01);

  const above = siteToScene(frame, [60, 5, 100]);
  assert.equal(clearOfGround(frame, above), above);
  const lifted = clearOfGround(frame, siteToScene(frame, [60, -20, 100]));
  near(heightKm(frame, lifted), 0.003, 1e-6);
  assert.ok(len(lifted.map((x, k) => x - siteToScene(frame, [60, 0, 100])[k])) < 0.004, 'straight up from where it was');
});
