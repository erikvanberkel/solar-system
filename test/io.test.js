import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOLCANOES, volcanoDirection, launchSpeed, plumeGrains } from '../src/astro/io.js';
import { moonOffsetKm, moonLight, periodDays } from '../src/astro/moons.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { createVoyager } from '../src/astro/voyager.js';
import { angleDeg, len, sub, assertClose } from './helpers.js';

// JPL Horizons: Io from Jupiter's centre, ecliptic J2000 km, by Julian date (TDB).
const REF = [
  [2443937.5, [3.856567919734711e5, -1.687646137346102e5, -3.612433238109224e2]],
  [2457000.5, [1.314234911169835e4, -4.204392182693125e5, -1.486808647070976e4]],
  [2461041.5, [3.711829634758106e5, -2.012935663765975e5, -1.969156881940231e3]],
  [2461041.94, [2.085330469712674e5, 3.681739734466661e5, 1.614448646782612e4]],
  [2461042.38, [-3.637223647726162e5, 2.125867890877208e5, 2.479535569737694e3]],
  [2461042.82, [-2.111568599847051e5, -3.628048073951834e5, -1.598951902919861e4]],
  [2461406.5, [3.740074305969045e4, 4.209365660783199e5, 1.579673125636927e4]],
];

test('Io within 0.1° and 200 km of Horizons', () => {
  for (const [jd, ref] of REF) {
    const p = moonOffsetKm('io', jd);
    assert.ok(angleDeg(p, ref) < 0.1, `${jd}: off by ${angleDeg(p, ref).toFixed(3)}°`);
    assert.ok(Math.abs(len(p) - len(ref)) < 200, `${jd}: distance off by ${len(p) - len(ref)} km`);
  }
});

test('its prime meridian faces Jupiter, and it is placed with Jupiter', () => {
  for (const [jd] of REF) {
    const offset = moonOffsetKm('io', jd);
    assert.ok(angleDeg(bodyOrientation('io', jd).meridian, offset.map((x) => -x)) < 1);
    const p = heliocentricPositions(jd);
    assertClose(sub(p.io, p.jupiter), offset, 1e-3);
  }
});

test("it passes through Jupiter's shadow every orbit", () => {
  const samples = Array.from({ length: 300 }, (_, k) => moonLight('io', 2461374.5 + (k / 300) * periodDays('io')));
  const dark = samples.filter((l) => l.sunlight === 0).length / samples.length;
  assert.ok(dark > 0.03 && dark < 0.08, `${dark}`);
});

test('Voyager 1 passes Io as it did, about 20,600 km out on 5 March 1979', () => {
  const voyager = createVoyager(JSON.parse(readFileSync('data/voyager1.json', 'utf8')));
  let best = { km: Infinity };
  for (let jd = 2443937.5; jd < 2443938.5; jd += 1 / 1440) {
    const planets = heliocentricPositions(jd);
    const km = len(sub(voyager.positionKm(jd, planets), planets.io));
    if (km < best.km) best = { km, jd };
  }
  assert.ok(Math.abs(best.km - 20600) < 1000, `${best.km} km`);
  assert.ok(Math.abs(best.jd - 2443938.135) < 0.02, `${best.jd}`); // 15:14 UT
});

test('volcanoes sit where the gazetteer puts them, longitude counted westward', () => {
  const loki = VOLCANOES.find((v) => v.name === 'Loki Patera');
  const [x, y, z] = volcanoDirection(loki);
  assert.ok(Math.abs((Math.asin(y) * 180) / Math.PI - 13.01) < 1e-9);
  // 308.79° W is 51.21° E, and east is toward −z.
  assert.ok(Math.abs((Math.atan2(-z, x) * 180) / Math.PI - 51.21) < 1e-9);
  assert.equal(new Set(VOLCANOES.map((v) => v.name)).size, VOLCANOES.length);
});

test('plumes reach their heights', () => {
  assert.ok(Math.abs(launchSpeed(300) - 0.97) < 0.03);
  assert.ok(launchSpeed(80) < launchSpeed(300));
  const grains = plumeGrains({ perPlume: 200 });
  const erupting = VOLCANOES.filter((v) => v.plume);
  assert.equal(grains.count, 200 * erupting.length);
  assert.ok(grains.grain.every(Number.isFinite));
  // No grain is fast enough to leave Io (2.56 km/s).
  for (let i = 0; i < grains.count; i++) {
    assert.ok(Math.hypot(...grains.velocity.subarray(3 * i, 3 * i + 3)) < 1.2);
  }
});
