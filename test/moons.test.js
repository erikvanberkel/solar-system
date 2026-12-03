import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moonOffsetKm, MOONS, MOON_IDS, lockedOrientation, moonLight, periodDays } from '../src/astro/moons.js';
import { orbitOffsetKm, orbitPeriodDays } from '../src/astro/moonOrbits.js';
import { MOON_CATALOG } from '../src/data/moonCatalog.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { len, sub, dot, angleDeg, assertClose } from './helpers.js';

const NEW_MAJOR = ['phobos', 'deimos', 'europa', 'ganymede', 'callisto', 'mimas', 'tethys', 'dione', 'rhea', 'iapetus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon'];
const entry = (id) => MOON_CATALOG.find((m) => m.id === id);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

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

test('the moons of other planets are the 20 major ones', () => {
  assert.deepEqual(MOON_IDS, ['io', 'enceladus', 'titan', 'triton', 'charon', ...NEW_MAJOR]);
});

test('a new major moon follows its orbit from the catalogue', () => {
  for (const id of NEW_MAJOR) {
    const { planet, orbit } = entry(id);
    assert.deepEqual(MOONS[id], { planet, semiMajorKm: orbit.aKm, eccentricity: orbit.e, orbit });
    for (const jd of [2443937.5, 2461377.5]) assert.deepEqual(moonOffsetKm(id, jd), orbitOffsetKm(orbit, jd));
    assert.equal(periodDays(id), orbitPeriodDays(orbit));
  }
  assert.ok(Math.abs(periodDays('europa') - 3.551) < 0.001);
});

test('a small moon follows its catalogue orbit too', () => {
  for (const id of ['metis', 'pan', 's-2019-s-41', 'puck', 'nereid', 'hydra']) {
    const { orbit } = entry(id);
    assert.deepEqual(moonOffsetKm(id, 2461377.5), orbitOffsetKm(orbit, 2461377.5));
    assert.equal(periodDays(id), orbitPeriodDays(orbit));
  }
});

test('every moon has a place at any date, far outside the fitted years too', () => {
  const finite = (v) => v.length === 3 && v.every(Number.isFinite);
  for (const jd of [2378496.5, 2451545, 2469807.5, 2816787.5]) { // 1800, 2000, 2050, 3000
    for (const { id } of MOON_CATALOG) {
      if (id === 'moon') continue; // Earth's Moon has its own formula in ephemeris.js
      assert.ok(finite(moonOffsetKm(id, jd)), `${id} at JD ${jd}`);
    }
    for (const id of NEW_MAJOR) {
      const { pole, meridian } = lockedOrientation(id, jd);
      assert.ok(finite(pole) && finite(meridian), `${id} turned at JD ${jd}`);
    }
  }
});

test('a new major moon keeps one face to its planet, its pole square to its orbit', () => {
  for (const id of ['europa', 'iapetus', 'oberon', 'phobos']) {
    const jd = 2461377.5;
    const { pole, meridian } = lockedOrientation(id, jd);
    assert.ok(angleDeg(meridian, moonOffsetKm(id, jd).map((x) => -x)) < 12); // tilt and oval orbit allowed for
    assert.ok(Math.abs(dot(pole, meridian)) < 1e-9);
    assert.ok(Math.abs(len(pole) - 1) < 1e-9 && Math.abs(len(meridian) - 1) < 1e-9);
    // Seen from the tip of the pole, the moon goes round counter-clockwise.
    const r = moonOffsetKm(id, jd);
    assert.ok(dot(pole, cross(r, sub(moonOffsetKm(id, jd + 0.01), r))) > 0, `${id} turns the wrong way`);
  }
});

test('the five moons the scenarios rely on have not moved', () => {
  // moonOffsetKm as it was before the fifteen new moons were added, km.
  const pinned = {
    io: [[399759.502383991, 129454.87971154605, 10714.71093641827], [229506.49090816654, -352094.65554878046, -9431.669237073282]],
    enceladus: [[160674.0810490952, -160140.61057661177, 68385.9724184605], [-25875.09399226113, -209063.5918934522, 112140.51160473737]],
    titan: [[-946889.9612898343, 767257.5024976886, -302115.397552095], [1174046.3650686976, 88783.08616457836, -162037.57296371856]],
    triton: [[-205764.36405876518, 124090.04124325205, 260991.64015105917], [-42458.022989460165, 243344.32557400953, 254626.79272958872]],
    charon: [[-6862.224847677657, -14465.481558487365, -11298.802123277375], [-1767.510565833976, 8874.011171261287, 17381.91727433988]],
  };
  for (const [id, [atJ2000, atNow]] of Object.entries(pinned)) {
    assertClose(moonOffsetKm(id, 2451545), atJ2000, 1e-6, `${id} at J2000`);
    assertClose(moonOffsetKm(id, 2461377.5), atNow, 1e-6, `${id} in December 2026`);
  }
});

/** Sunlight on a moon through one orbit, from jd. */
const lightOverOrbit = (id, jd, n = 600) => Array.from({ length: n }, (_, k) => moonLight(id, jd + (k / n) * periodDays(id)).sunlight);

test('the Galilean moons pass through Jupiter\'s shadow', () => {
  for (const id of ['europa', 'ganymede']) {
    const light = lightOverOrbit(id, 2461377.5);
    assert.ok(Math.min(...light) < 0.5, `${id} never in shadow`);
    assert.ok(light.filter((s) => s === 1).length > 0.9 * light.length, `${id} lit most of the way round`);
  }
});

test('Mars\'s and Uranus\'s moons darken in their planet\'s shadow too', () => {
  assert.ok(Math.min(...lightOverOrbit('phobos', 2461377.5)) < 0.5, 'Phobos');
  // Uranus lies on its side, so its moons pass through its shadow only in the
  // years around its equinox (December 2007), and never near its solstice.
  assert.ok(Math.min(...lightOverOrbit('miranda', 2454441.5)) < 0.5, 'Miranda at the equinox');
  assert.equal(Math.min(...lightOverOrbit('miranda', 2461377.5)), 1, 'Miranda near the solstice');
});
