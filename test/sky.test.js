import test from 'node:test';
import assert from 'node:assert/strict';
import { eclToScene, equToEcl, SKY_TILT_X_RAD } from '../src/astro/frames.js';

const rad = (deg) => (deg * Math.PI) / 180;

/** A right ascension and declination as a unit vector. */
function equatorial(raDeg, decDeg) {
  const c = Math.cos(rad(decDeg));
  return [c * Math.cos(rad(raDeg)), c * Math.sin(rad(raDeg)), Math.sin(rad(decDeg))];
}

/** Where the sky map draws that vector (north up y), after the scene turns it. */
function onSky([x, y, z]) {
  const [X, Y, Z] = [x, z, -y];
  const c = Math.cos(SKY_TILT_X_RAD);
  const s = Math.sin(SKY_TILT_X_RAD);
  return [X, Y * c - Z * s, Y * s + Z * c];
}

test('the sky map lines up with the frame the planets are drawn in', () => {
  for (const [ra, dec] of [[0, 0], [90, 0], [0, 90], [266.4, -28.9], [101.3, -16.7]]) {
    const v = equatorial(ra, dec);
    const expected = eclToScene(equToEcl(v));
    onSky(v).forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-12));
  }
});

test('the galactic centre sits just south of the ecliptic and the band is steeply tilted', () => {
  const [, centreUp] = onSky(equatorial(266.405, -28.936));
  assert.ok(Math.abs((Math.asin(centreUp) * 180) / Math.PI - -5.5) < 0.2);
  const [, poleUp] = onSky(equatorial(192.859, 27.128)); // north galactic pole
  assert.ok(Math.abs((Math.acos(poleUp) * 180) / Math.PI - 60.2) < 0.2);
});
