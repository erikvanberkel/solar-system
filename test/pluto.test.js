import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heliocentricPositions, planetHeliocentric } from '../src/astro/ephemeris.js';
import { moonOffsetKm } from '../src/astro/moons.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { len, sub, dot, unit, angleDeg, relErr } from './helpers.js';

// JPL Horizons, ecliptic J2000 km, at the Julian date (TDB) given first.
const PLUTO = [2461041.5, 2.876454612e9, -4.43593298e9, -3.571668914e8]; // Pluto's centre from the Sun, 1 January 2026
const CHARON = [ // Charon from Pluto's centre
  [2453755.5, -12177, -15073, -2941], // 20 January 2006, the day after New Horizons' launch
  [2457217.99, -14393, -10833, 7720], // 14 July 2015, its closest approach
  [2461041.5, 10163, 608, -16742],
];
const DEG = Math.PI / 180;

test('Pluto is where JPL puts it, to within 0.2° and 0.5%, like the planets', () => {
  const [jd, ...want] = PLUTO;
  const got = heliocentricPositions(jd).pluto;
  assert.ok(angleDeg(got, want) < 0.2, `off by ${angleDeg(got, want).toFixed(3)}°`);
  assert.ok(relErr(len(got), len(want)) < 0.005, `distance off by ${(relErr(len(got), len(want)) * 100).toFixed(2)}%`);
});

test('Charon circles Pluto within 50 km of where JPL puts it', () => {
  for (const [jd, ...want] of CHARON) {
    const off = len(sub(moonOffsetKm('charon', jd), want));
    assert.ok(off < 50, `JD ${jd}: ${Math.round(off)} km off`);
    const pos = heliocentricPositions(jd);
    assert.ok(len(sub(sub(pos.charon, pos.pluto), want)) < 50, `JD ${jd}: heliocentric positions disagree`);
  }
});

test('Pluto swings round the point it and Charon circle, 2,130 km from its centre, opposite Charon', () => {
  // JPL: Pluto's centre lies 2,132 km from the barycentre of the pair.
  for (const [jd] of CHARON) {
    const pos = heliocentricPositions(jd);
    const fromBarycentre = sub(pos.pluto, planetHeliocentric('pluto', jd));
    assert.ok(Math.abs(len(fromBarycentre) - 2132) < 15, `${Math.round(len(fromBarycentre))} km`);
    assert.ok(angleDeg(fromBarycentre, sub(pos.pluto, pos.charon)) < 0.01, 'not opposite Charon');
  }
});

test('Pluto turns one face to Charon: its prime meridian, by definition', () => {
  for (const [jd] of CHARON) {
    const toCharon = unit(moonOffsetKm('charon', jd));
    assert.ok(dot(bodyOrientation('pluto', jd).meridian, toCharon) > Math.cos(0.5 * DEG), `JD ${jd}`);
  }
});

test('in July 2015 the Sun stood over Pluto\'s north, the side New Horizons mapped, about 52° up', () => {
  // The maps put the pole Pluto turns about anticlockwise (IAU's positive pole) at the top.
  const jd = 2457217.99;
  const toSun = unit(heliocentricPositions(jd).pluto.map((x) => -x));
  const latitude = Math.asin(dot(bodyOrientation('pluto', jd).pole, toSun)) / DEG;
  assert.ok(latitude > 49 && latitude < 54, `the Sun at ${latitude.toFixed(1)}°`);
});
