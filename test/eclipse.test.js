import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHADOW_CASTERS, sunCover } from '../src/astro/eclipse.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { jdFromDate } from '../src/astro/time.js';
import { sub, unit, len } from './helpers.js';

const SUN_KM = 695700;
const EARTH_KM = 6378.1;
const MOON_KM = 1737.4;

test('a planet is shadowed by its major moons, a moon by its planet', () => {
  assert.deepEqual(SHADOW_CASTERS.earth.map((c) => c.id), ['moon']);
  assert.deepEqual(SHADOW_CASTERS.moon.map((c) => c.id), ['earth']);
  assert.deepEqual(SHADOW_CASTERS.jupiter.map((c) => c.id), ['io', 'europa', 'ganymede', 'callisto']);
  assert.equal(SHADOW_CASTERS.saturn.length, 7);
  assert.equal(SHADOW_CASTERS.mercury, undefined);
  assert.ok(SHADOW_CASTERS.io[0].flattening > 0.06); // Jupiter's shadow is as flattened as Jupiter
});

test('sunCover: none beside the globe or behind the point, all in the middle of the shadow', () => {
  const toSun = [1, 0, 0];
  assert.equal(sunCover([100, 0, 0], 1, toSun, 0.005), 1);
  assert.equal(sunCover([-100, 0, 0], 1, toSun, 0.005), 0);
  assert.equal(sunCover([100, 3, 0], 1, toSun, 0.005), 0);
  const edge = sunCover([100, 1, 0], 1, toSun, 0.005);
  assert.ok(edge > 0.4 && edge < 0.6, `half hidden at the shadow's edge: ${edge}`);
});

test('sunCover: a globe smaller in the sky than the Sun hides only its share', () => {
  const cover = sunCover([1000, 0, 0], 1, [1, 0, 0], 0.002);
  assert.ok(Math.abs(cover - 0.25) < 1e-9, `${cover}`);
});

test('sunCover: a flattened globe casts a flattened shadow', () => {
  const pole = [0, 0, 1];
  assert.equal(sunCover([100, 0, 0.95], 1, [1, 0, 0], 1e-4, pole, 0.1), 0);
  assert.equal(sunCover([100, 0.95, 0], 1, [1, 0, 0], 1e-4, pole, 0.1), 1);
});

/** The darkest that the Moon's shadow makes any point of Earth's sunlit face at a date. */
function deepestCoverOnEarth(date) {
  const p = heliocentricPositions(jdFromDate(new Date(date)));
  const toSun = unit(p.earth.map((x) => -x));
  const sunSize = SUN_KM / len(p.earth);
  const moon = sub(p.moon, p.earth);
  let deepest = 0;
  for (let i = 0; i < 4000; i++) {
    // Points spread evenly over the globe.
    const z = 1 - (2 * (i + 0.5)) / 4000;
    const a = i * 2.399963;
    const at = [Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z].map((x) => x * EARTH_KM);
    if (at[0] * toSun[0] + at[1] * toSun[1] + at[2] * toSun[2] <= 0) continue;
    deepest = Math.max(deepest, sunCover(sub(moon, at), MOON_KM, toSun, sunSize));
  }
  return deepest;
}

test('the Moon\'s shadow falls on Earth during the solar eclipse of 8 April 2024, and not a week later', () => {
  assert.ok(deepestCoverOnEarth('2024-04-08T18:18:00Z') > 0.8);
  assert.equal(deepestCoverOnEarth('2024-04-15T18:18:00Z'), 0);
});

test('the Moon is in Earth\'s shadow during the lunar eclipse of 27 July 2018, and not a week later', () => {
  const cover = (date) => {
    const p = heliocentricPositions(jdFromDate(new Date(date)));
    return sunCover(sub(p.earth, p.moon), EARTH_KM, unit(p.moon.map((x) => -x)), SUN_KM / len(p.moon));
  };
  assert.equal(cover('2018-07-27T20:22:00Z'), 1);
  assert.equal(cover('2018-08-03T20:22:00Z'), 0);
});
