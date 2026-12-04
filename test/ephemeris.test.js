import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heliocentricPositions, earthHeliocentric, solveKepler, PLANET_IDS, AROUND_SUN_IDS, AU_KM } from '../src/astro/ephemeris.js';
import { MOONS, MOON_IDS, moonOffsetKm } from '../src/astro/moons.js';
import { equToEcl, eclToScene, OBLIQUITY_J2000_RAD } from '../src/astro/frames.js';
import { angleDeg, len, relErr, sub, assertClose } from './helpers.js';

// JPL Horizons heliocentric ecliptic J2000 vectors (km), 2026-01-01 00:00 TDB.
const JD = 2461041.5;
const REF = {
  mercury: [-3.219365690676167e7, -6.121658798298460e7, -2.049979952579837e6],
  venus: [1.329584729627933e7, -1.079741155459946e8, -2.250558830319598e6],
  earth: [-2.607213844816194e7, 1.447746738210197e8, -8.892861905746162e3],
  mars: [5.094999446228143e7, -2.074925482420174e8, -5.597537454939082e6],
  jupiter: [-2.534193453689120e8, 7.373503057947004e8, 2.606925500009716e6],
  saturn: [1.422278067199840e9, 3.855721158159366e7, -5.728636261760134e7],
  uranus: [1.478073477048096e9, 2.513246041429985e9, -9.831518176030874e6],
  neptune: [4.468805898190670e9, 7.763207126367633e7, -1.045790075770329e8],
};
const MOON_GEO = [1.443257274919273e5, 3.293958308956202e5, 3.175297634320188e4];

test('planets within 0.2° and 0.5% of Horizons', () => {
  const pos = heliocentricPositions(JD);
  for (const id of PLANET_IDS) {
    const a = angleDeg(pos[id], REF[id]);
    assert.ok(a < 0.2, `${id} off by ${a.toFixed(3)}°`);
    const e = relErr(len(pos[id]), len(REF[id]));
    assert.ok(e < 0.005, `${id} distance off by ${(e * 100).toFixed(2)}%`);
  }
  assert.deepEqual(pos.sun, [0, 0, 0]);
});

test('moon within 0.5° and 1% of Horizons', () => {
  const pos = heliocentricPositions(JD);
  const geo = sub(pos.moon, pos.earth);
  const a = angleDeg(geo, MOON_GEO);
  assert.ok(a < 0.5, `moon off by ${a.toFixed(3)}°`);
  const e = relErr(len(geo), len(MOON_GEO));
  assert.ok(e < 0.01, `moon distance off by ${(e * 100).toFixed(2)}%`);
});

// A flight's path asks for every body thousands of times over and reads only a few.
test('each moon of another planet is worked out only when read, and then kept', () => {
  const pos = heliocentricPositions(JD);
  const held = (id) => Object.getOwnPropertyDescriptor(pos, id).value;
  for (const id of MOON_IDS) assert.equal(held(id), undefined, `${id} was worked out before it was read`);
  const titan = pos.titan;
  assert.equal(held('titan'), titan);
  assert.equal(pos.titan, titan);
  assert.equal(held('io'), undefined);
});

test('a moon read late is, to the last bit, its planet plus its offset, in the same place among the keys', () => {
  for (const jd of [2086308.5, JD, 2470000.25, 3182030.5]) {
    const pos = heliocentricPositions(jd);
    assert.deepEqual(Object.keys(pos), ['sun', ...AROUND_SUN_IDS, 'moon', ...MOON_IDS]);
    for (const id of [...MOON_IDS].reverse()) {
      const offset = moonOffsetKm(id, jd);
      assert.deepEqual(pos[id], pos[MOONS[id].planet].map((x, k) => x + offset[k]), `${id} at ${jd}`);
    }
  }
});

test('kepler solver', () => {
  for (const e of [0, 0.2, 0.9]) {
    for (const M of [-3, -1, 0, 0.5, 3]) {
      const E = solveKepler(M, e);
      assert.ok(Math.abs(E - e * Math.sin(E) - M) < 1e-10, `e=${e} M=${M}`);
    }
  }
});

test('far dates stay finite', () => {
  for (const jd of [2086308.5, 3182030.5]) {
    const pos = heliocentricPositions(jd);
    for (const [id, v] of Object.entries(pos)) {
      assert.ok(v.every(Number.isFinite), `${id} at ${jd}`);
    }
  }
});

test('earthHeliocentric is Earth as heliocentricPositions has it', () => {
  for (const jd of [2451545, 2460000.25, 2444000.7]) assert.deepEqual(earthHeliocentric(jd), heliocentricPositions(jd).earth);
});

test('frames', () => {
  assert.ok(Math.abs(OBLIQUITY_J2000_RAD - (23.4392911 * Math.PI) / 180) < 1e-15);
  const e = OBLIQUITY_J2000_RAD;
  assertClose(equToEcl([0, 0, 1]), [0, Math.sin(e), Math.cos(e)], 1e-12);
  assertClose(equToEcl([1, 0, 0]), [1, 0, 0], 1e-12);
  assert.deepEqual(eclToScene([1, 2, 3]), [1, 3, -2]);
  assert.equal(AU_KM, 149597870.7);
});
