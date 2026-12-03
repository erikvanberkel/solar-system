import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { orbitOpacityFactor } from '../src/scene/orbitFade.js';
import { pushOutside } from '../src/camera/flight.js';
import { len } from './helpers.js';
import { shouldFocusOnClick } from '../src/camera/input.js';
import { remapHeliocentric, mapHeliocentric, RE_KM } from '../src/scale.js';

const RE = RE_KM;

test('orbits stay fully visible in the overview (Sun focus)', () => {
  const k = orbitOpacityFactor({ id: 'earth', focusId: 'sun', cameraDistanceKm: 2.2 * 428 * RE, focusRadiusKm: 25 * RE, focusHelioDistanceKm: 0 });
  assert.equal(k, 1);
});

test('orbits stay visible when a gas giant is focused but the system is in view', () => {
  const k = orbitOpacityFactor({ id: 'saturn', focusId: 'jupiter', cameraDistanceKm: 2.2 * 428 * RE, focusRadiusKm: 71492, focusHelioDistanceKm: 165 * RE });
  assert.equal(k, 1);
});

test('other orbits fade in an Earth close-up, the Moon orbit stays', () => {
  const near = { focusId: 'earth', cameraDistanceKm: 3.5 * RE, focusRadiusKm: RE, focusHelioDistanceKm: 77 * RE };
  assert.ok(orbitOpacityFactor({ id: 'mars', ...near }) < 0.05);
  assert.equal(orbitOpacityFactor({ id: 'moon', ...near }), 1);
  assert.equal(orbitOpacityFactor({ id: 'earth', ...near }), 0);
});

test('pushOutside lets the camera reach a spacecraft skimming a body, but no deeper', () => {
  const earth = [{ centerKm: [0, 0, 0], radiusKm: 6378 }];
  const iss = [6800, 0, 0]; // 1.07 radii out, inside the usual 1.1-radius margin
  // Just above the station: left where it is.
  assert.deepEqual(pushOutside([6800.1, 0.2, 0], earth, 1.1, iss), [6800.1, 0.2, 0]);
  // Below the station: lifted to the station's own height, not to 1.1 radii.
  const p = pushOutside([6790, 0, 0], earth, 1.1, iss);
  assert.ok(Math.abs(len(p) - 6800) < 1e-6);
  // Flying to Earth itself, the margin stays.
  assert.ok(Math.abs(len(pushOutside([6500, 0, 0], earth, 1.1, [0, 0, 0])) - 1.1 * 6378) < 1e-6);
});

test('pushOutside keeps the camera out of bodies', () => {
  const spheres = [{ centerKm: [0, 0, 0], radiusKm: 100 }, { centerKm: [1000, 0, 0], radiusKm: 10 }];
  const p = pushOutside([50, 0, 0], spheres, 1.1);
  assert.ok(Math.abs(Math.hypot(...p) - 110) < 1e-9);
  assert.deepEqual(pushOutside([500, 0, 0], spheres, 1.1), [500, 0, 0]);
  const q = pushOutside([1001, 0, 0], spheres, 1.1);
  assert.ok(Math.abs(Math.hypot(q[0] - 1000, q[1], q[2]) - 11) < 1e-9);
  const c = pushOutside([0, 0, 0], spheres, 1.1);
  assert.ok(Math.abs(Math.hypot(...c) - 110) < 1e-9);
});

test('clicking the focused body re-focuses it when the camera is far away', () => {
  assert.equal(shouldFocusOnClick({ id: 'sun', focusId: 'sun', cameraDistanceKm: 6e6, frameDistanceKm: 5.6e5 }), true);
  assert.equal(shouldFocusOnClick({ id: 'earth', focusId: 'earth', cameraDistanceKm: 22000, frameDistanceKm: 22300 }), false);
  assert.equal(shouldFocusOnClick({ id: 'mars', focusId: 'earth', cameraDistanceKm: 22000, frameDistanceKm: 22300 }), true);
  assert.equal(shouldFocusOnClick({ id: null, focusId: 'earth', cameraDistanceKm: 1, frameDistanceKm: 1 }), false);
});

test('remapHeliocentric moves a mapped point to another scale', () => {
  const x = [4.4e9, 1e8, -2e8];
  for (const [a, b] of [[1, 0], [0, 1], [0.3, 0.8]]) {
    const r = remapHeliocentric(mapHeliocentric(x, a), a, b);
    const e = mapHeliocentric(x, b);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(r[i] - e[i]) <= 1e-6 * Math.hypot(...e), `${a}->${b}`);
  }
  assert.deepEqual(remapHeliocentric([0, 0, 0], 1, 0), [0, 0, 0]);
});

test('GLSL smoothstep calls have edge0 < edge1 (reversed edges are undefined in GLSL)', () => {
  const dir = 'src/scene';
  const files = [...readdirSync(dir).map((f) => `${dir}/${f}`), ...readdirSync(`${dir}/shaders`).map((f) => `${dir}/shaders/${f}`)]
    .filter((f) => f.endsWith('.js'));
  const bad = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    // Only shader code: inside template literals.
    for (const block of src.match(/`[^`]*`/gs) ?? []) {
      for (const m of block.matchAll(/smoothstep\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,/g)) {
        if (!(Number(m[1]) < Number(m[2]))) bad.push(`${f}: ${m[0]}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('a moon\'s orbit stays while its planet, or anything in its system, is in focus', () => {
  const close = { cameraDistanceKm: 3 * 60268, focusRadiusKm: 60268, focusHelioDistanceKm: 226 * RE };
  assert.equal(orbitOpacityFactor({ id: 'titan', focusId: 'saturn', ...close }), 1);
  assert.equal(orbitOpacityFactor({ id: 'titan', focusId: 'cassini', focusInSystem: true, ...close, focusRadiusKm: 10 }), 1);
  assert.equal(orbitOpacityFactor({ id: 'titan', focusId: 'earth', cameraDistanceKm: 3.5 * RE, focusRadiusKm: RE, focusHelioDistanceKm: 77 * RE }), 0);
  assert.ok(orbitOpacityFactor({ id: 'saturn', focusId: 'saturn', ...close }) < 0.05);
});

test("a moon's orbit is not drawn from outside its system, such as in the overview", () => {
  assert.equal(orbitOpacityFactor({ id: 'titan', focusId: 'sun', focusInSystem: false, cameraDistanceKm: 6e6, focusRadiusKm: 159000, focusHelioDistanceKm: 0 }), 0);
  assert.equal(orbitOpacityFactor({ id: 'moon', focusId: 'mars', focusInSystem: false, cameraDistanceKm: 6e6, focusRadiusKm: 3390, focusHelioDistanceKm: 2e8 }), 0);
});
