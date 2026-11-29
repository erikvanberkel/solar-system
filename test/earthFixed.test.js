import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  earthFixedBasis,
  surfacePointKm,
  elevationDeg,
  greatCircleKm,
  greatCirclePoints,
} from '../src/astro/earthFixed.js';
import { equatorOfDateInScene } from '../src/astro/satellites.js';
import { angleDeg, len, unit } from './helpers.js';

const JD = 2461373.77; // the Starlink snapshot
const basisAt = (jd) => earthFixedBasis(jd, equatorOfDateInScene(jd));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mod360 = (x) => ((x % 360) + 360) % 360;

test('the pole points along the frame z axis', () => {
  assert.ok(angleDeg(basisAt(JD).pole, [0, 0, 1]) < 0.05);
});

// The globe turns by the IAU WGCCRE formula, which runs about 0.38° (some 40 km at the
// equator) from Greenwich sidereal time in 2026. Points follow the globe as drawn.
test('the prime meridian sits near Greenwich sidereal time', () => {
  for (const jd of [JD, JD + 0.13, JD + 0.41]) {
    const m = basisAt(jd).meridian;
    const ra = mod360((Math.atan2(m[1], m[0]) * 180) / Math.PI);
    const gmst = mod360(280.46061837 + 360.98564736629 * (jd - 2451545));
    const diff = Math.abs(((ra - gmst + 540) % 360) - 180);
    assert.ok(diff < 0.5, `RA ${ra} vs GMST ${gmst} at ${jd}`);
  }
});

test('east is 90 degrees from the meridian, toward the east', () => {
  const b = basisAt(JD);
  assert.ok(Math.abs(angleDeg(b.meridian, b.east) - 90) < 1e-9);
  assert.ok(angleDeg(cross(b.meridian, b.east), b.pole) < 1e-6);
});

test('surface points use the flattened Earth', () => {
  const b = basisAt(JD);
  assert.ok(Math.abs(len(surfacePointKm(90, 0, b)) - 6356.8) < 1e-6);
  assert.ok(Math.abs(len(surfacePointKm(0, 33, b)) - 6378.1) < 1e-6);
  assert.ok(Math.abs(len(surfacePointKm(0, 33, b, 8)) - 6386.1) < 1e-6);
  assert.ok(angleDeg(surfacePointKm(0, 90, b), b.east) < 1e-9);
});

test('elevation above the local horizon', () => {
  const g = [6378.1, 0, 0];
  assert.ok(Math.abs(elevationDeg(g, [6878.1, 0, 0]) - 90) < 1e-9);
  assert.ok(Math.abs(elevationDeg(g, [6378.1, 1000, 0])) < 0.01);
  assert.ok(elevationDeg(g, [6000, 1000, 0]) < 0);
});

test('great-circle distance from London to New York', () => {
  const b = basisAt(JD);
  const d = greatCircleKm(surfacePointKm(51.507, -0.128, b), surfacePointKm(40.713, -74.006, b));
  assert.ok(Math.abs(d - 5570) / 5570 < 0.01, `${d} km`);
});

test('great-circle points run from one end to the other, lifted', () => {
  const a = [6378.1, 0, 0];
  const b = [0, 6378.1, 0];
  const pts = greatCirclePoints(a, b, 8, 5);
  assert.equal(pts.length, 9);
  assert.ok(angleDeg(pts[0], a) < 1e-6 && Math.abs(len(pts[0]) - 6383.1) < 1e-9);
  assert.ok(angleDeg(pts[8], b) < 1e-6);
  assert.ok(angleDeg(pts[4], unit([1, 1, 0])) < 1e-6);
});
