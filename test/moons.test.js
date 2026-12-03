import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moonOffsetKm, MOONS, MOON_IDS } from '../src/astro/moons.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { len, sub, angleDeg } from './helpers.js';

// JPL Horizons (SAT441 via the Horizons system): moon relative to Saturn's
// centre, ecliptic J2000 km, at the Julian date (TDB) given first.
const HORIZONS = {
  titan: [
    [2453385, 148654, -1067385, 535979], // 14 January 2005, Huygens lands
    [2455348.5, 1015918, -581275, 199531],
    [2457324.125, 426381, -1013406, 480206],
    [2457865.75, 183314, -1067015, 531772], // 22 April 2017, the last Titan flyby
  ],
  enceladus: [
    [2453385, -40594, -205581, 111625],
    [2455348.5, -63565, -200908, 111372],
    [2457324.125, -230508, -41118, 43842], // 28 October 2015, the deepest plume dive
    [2457865.75, 102531, -193154, 91258],
  ],
};

test('Titan and Enceladus are where JPL puts them, to within a few thousand km', () => {
  // Their mean orbits are not exact, so a spacecraft passing close is hung on
  // the app's moon (see createFlight); these limits keep that correction small.
  const limitKm = { titan: 1500, enceladus: 2500 };
  for (const [id, rows] of Object.entries(HORIZONS)) {
    for (const [jd, ...want] of rows) {
      const got = moonOffsetKm(id, jd);
      const off = len(sub(got, want));
      assert.ok(off < limitKm[id], `${id} at JD ${jd}: ${Math.round(off)} km off`);
    }
  }
});

test('the moons circle Saturn in its equatorial plane at their real distances', () => {
  const radius = { titan: [1.186e6, 1.257e6], enceladus: [2.36e5, 2.40e5] };
  // Saturn's pole, ecliptic J2000 (IAU: RA 40.59°, Dec 83.54° on the equator).
  const pole = [0.0853, 0.4624, 0.8826];
  for (const id of ['titan', 'enceladus']) {
    for (let jd = 2453000; jd < 2458000; jd += 37.3) {
      const r = moonOffsetKm(id, jd);
      assert.ok(len(r) > radius[id][0] && len(r) < radius[id][1], `${id}: ${len(r)} km`);
      assert.ok(Math.abs(angleDeg(r, pole) - 90) < 1, `${id} ${angleDeg(r, pole)}° from the pole`);
    }
  }
});

test('heliocentric positions include the moons, around their planets', () => {
  const jd = 2457324.125;
  const all = heliocentricPositions(jd);
  for (const id of MOON_IDS) assert.deepEqual(all[id], all[MOONS[id].planet].map((x, k) => x + moonOffsetKm(id, jd)[k]));
});
