import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARS, bodyPointKm, localFrame, capFor, bodyToEcliptic, bodyToScene } from '../src/astro/marsFixed.js';
import { bodyOrientation, sceneBasis } from '../src/astro/rotation.js';
import { eclToScene } from '../src/astro/frames.js';
import { angleDeg, dot, len } from './helpers.js';

const GALE = [-4.59, 137.44];
const JEZERO = [18.44, 77.45];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

test('the drawn globe: equator and pole radii, 90°E on −Z, prime meridian on +X', () => {
  assert.deepEqual(MARS, { equatorialKm: 3396.2, polarKm: 3376.2 });
  assert.ok(Math.abs(len(bodyPointKm(0, 33)) - 3396.2) < 1e-9);
  assert.ok(Math.abs(len(bodyPointKm(90, 0)) - 3376.2) < 1e-9);
  assert.ok(angleDeg(bodyPointKm(0, 90), [0, 0, -1]) < 1e-9);
  assert.ok(angleDeg(bodyPointKm(0, 0), [1, 0, 0]) < 1e-9);
});

test('a point lands where the map shows it', () => {
  // three's SphereGeometry: u = φ/2π with x = −cos(φ)·sin(θ), z = sin(φ)·sin(θ); v = 1 − θ/π.
  for (const [lat, lon] of [GALE, JEZERO]) {
    const { dir } = capFor(lat, lon, 10);
    const theta = Math.acos(dir[1]);
    let phi = Math.atan2(dir[2], -dir[0]);
    if (phi < 0) phi += 2 * Math.PI;
    assert.ok(Math.abs(phi / (2 * Math.PI) - (lon + 180) / 360) < 1e-9);
    assert.ok(Math.abs(1 - theta / Math.PI - (lat + 90) / 180) < 1e-9);
  }
});

test('heights go along the radial', () => {
  for (const [lat, lon] of [GALE, JEZERO]) {
    assert.ok(Math.abs(len(bodyPointKm(lat, lon, 1)) - len(bodyPointKm(lat, lon)) - 1) < 1e-9);
    assert.ok(angleDeg(bodyPointKm(lat, lon, 5), bodyPointKm(lat, lon)) < 1e-4);
  }
});

test('the local frame is right-handed: east × north = up', () => {
  for (const [lat, lon] of [GALE, JEZERO]) {
    const { up, east, north } = localFrame(lat, lon);
    const c = cross(east, north);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(c[k] - up[k]) < 1e-12);
    assert.ok(Math.abs(dot(up, east)) < 1e-12 && Math.abs(dot(up, north)) < 1e-12);
    assert.ok(angleDeg(up, bodyPointKm(lat, lon)) < 1e-4);
  }
});

test('body frame to ecliptic agrees with the scene basis', () => {
  for (const jd of [2459000.5, 2461375.5]) {
    const basis = sceneBasis(bodyOrientation('mars', jd));
    for (const v of [[3396.2, 0, 0], [100, -2000, 3000], bodyPointKm(...GALE, 4)]) {
      const a = eclToScene(bodyToEcliptic(v, jd));
      const b = bodyToScene(v, basis);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-6);
    }
  }
});

test('the hole: cosAngle = cos(radiusKm / 3396.2 rad); dir is a unit vector', () => {
  const { dir, cosAngle } = capFor(...JEZERO, 25);
  assert.ok(Math.abs(len(dir) - 1) < 1e-12);
  assert.ok(Math.abs(cosAngle - Math.cos(25 / 3396.2)) < 1e-12);
});
