import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plumeActivity, ventJets, plumeGrains, TIGER_STRIPES, GM_KM3_S2 } from '../src/astro/enceladus.js';
import { moonOffsetKm, meanAnomaly, moonLight, planetShadowLight, periodDays, PLANET_GLOBES } from '../src/astro/moons.js';
import { flightSeconds, bodyDirection, MAX_FLIGHT_S } from '../src/astro/plume.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { orbitOpacityFactor } from '../src/scene/orbitFade.js';
import { arrivalFromSun } from '../src/camera/flight.js';
import { angleDeg, len, sub, dot, assertClose } from './helpers.js';

// JPL Horizons: Enceladus from Saturn's centre, ecliptic J2000 km, by Julian date (TDB).
const offsetKm = (jd) => moonOffsetKm('enceladus', jd);
const PERIOD_DAYS = periodDays('enceladus');
const shadow = (offset, toSun, pole) => planetShadowLight(offset, toSun, pole, PLANET_GLOBES.saturn);

const REF = [
  [2457000.5, [-1.431066209022678e5, 1.748097053214854e5, -7.768072598299313e4]],
  [2461041.5, [-2.358658370892585e5, -1.183352633310321e4, 2.907413053843278e4]],
  [2461041.84, [2.338491669717314e4, -2.097610761558365e5, 1.076453062472953e5]],
  [2461042.18, [2.361357327337344e5, 1.083926783799566e4, -2.857928434471006e4]],
  [2461042.52, [-1.778358497432226e4, 2.119469444538878e5, -1.093337762145252e5]],
  [2461406.5, [1.885235388417272e5, -1.348993557830532e5, 5.243775311120004e4]],
];

test('Enceladus within 0.3° and 100 km of Horizons', () => {
  for (const [jd, ref] of REF) {
    const p = offsetKm(jd);
    assert.ok(angleDeg(p, ref) < 0.3, `${jd}: off by ${angleDeg(p, ref).toFixed(2)}°`);
    assert.ok(Math.abs(len(p) - len(ref)) < 100, `${jd}: distance off by ${len(p) - len(ref)} km`);
  }
});

test('it is placed with Saturn in the heliocentric positions', () => {
  const [jd] = REF[1];
  const p = heliocentricPositions(jd);
  assertClose(sub(p.enceladus, p.saturn), offsetKm(jd), 1e-3);
});

test('its prime meridian faces Saturn', () => {
  for (const [jd] of REF) {
    const { meridian } = bodyOrientation('enceladus', jd);
    const toSaturn = offsetKm(jd).map((x) => -x);
    assert.ok(angleDeg(meridian, toSaturn) < 1);
  }
});

test('the jets blow hardest near the far point of the orbit', () => {
  let near = null, far = null, strongest = null;
  for (let k = 0; k < 400; k++) {
    const jd = 2461041.5 + (k / 400) * PERIOD_DAYS * 1.01;
    const r = len(offsetKm(jd));
    const s = plumeActivity(jd);
    assert.ok(s >= 0.3 - 1e-9 && s <= 1 + 1e-9);
    if (!near || r < near.r) near = { r, s };
    if (!far || r > far.r) far = { r, s };
    if (!strongest || s > strongest.s) strongest = { s, M: meanAnomaly('enceladus', jd) };
  }
  assert.ok(far.s > 2 * near.s);
  assert.ok(Math.abs((strongest.M * 180) / Math.PI - 200) < 3);
});

test("Saturn's shadow", () => {
  const pole = [0, 0, 1];
  const toSun = [1, 0, 0];
  assert.equal(shadow([-238000, 0, 0], toSun, pole), 0, 'behind the planet');
  assert.equal(shadow([238000, 0, 0], toSun, pole), 1, 'on the Sun side');
  assert.equal(shadow([0, 238000, 0], toSun, pole), 1, 'beside it');
  // The flattened globe casts a shadow shorter pole to pole than across.
  assert.equal(shadow([-238000, 0, 57000], toSun, pole), 1);
  assert.equal(shadow([-238000, 57000, 0], toSun, pole), 0);
});

test('light on Enceladus: eclipsed once an orbit in late 2026, Saturn full at noon', () => {
  const samples = Array.from({ length: 300 }, (_, k) => moonLight('enceladus', 2461374.5 + (k / 300) * PERIOD_DAYS));
  assert.ok(samples.some((l) => l.sunlight === 0));
  assert.ok(samples.filter((l) => l.sunlight === 1).length > 200);
  assert.ok(Math.max(...samples.map((l) => l.planetPhase)) > 0.95);
  assert.ok(Math.min(...samples.map((l) => l.planetPhase)) < 0.05);
});

test('about a hundred jets, all on the south polar stripes', () => {
  const jets = ventJets();
  assert.ok(jets.length >= 95 && jets.length <= 105);
  for (const jet of jets) {
    assert.ok(jet.at[1] < Math.sin((-68 * Math.PI) / 180), 'south of 68° S');
    assert.ok((Math.acos(dot(jet.at, jet.aim)) * 180) / Math.PI <= 25.01);
    assert.ok(jet.strength >= 0.25 && jet.strength <= 1);
  }
  assert.equal(new Set(jets.map((j) => j.stripe)).size, TIGER_STRIPES.length);
  assert.deepEqual(ventJets(), jets, 'the same every time');
});

test('body directions follow the map: north up y, east toward −z', () => {
  assertClose(bodyDirection(90, 0), [0, 1, 0], 1e-12);
  assertClose(bodyDirection(0, 0), [1, 0, 0], 1e-12);
  assertClose(bodyDirection(0, 90), [0, 0, -1], 1e-12);
});

test('slow grains fall back, fast ones keep going', () => {
  const pole = [0, -248.3, 0];
  const slow = flightSeconds(pole, [0, -0.06, 0], GM_KM3_S2);
  assert.ok(slow > 800 && slow < 1500, `${slow} s`);
  assert.equal(flightSeconds(pole, [0, -0.3, 0], GM_KM3_S2), MAX_FLIGHT_S);
});

test('plume grains', () => {
  const g = plumeGrains({ perJet: 10, curtain: 100 });
  assert.equal(g.count, ventJets().length * 10 + 100);
  for (const a of [g.origin, g.velocity, g.grain]) {
    assert.equal(a.length, 3 * g.count);
    assert.ok(a.every(Number.isFinite));
  }
  for (let i = 0; i < g.count; i++) {
    // Thrown outward from the surface.
    const out = [0, 1, 2].reduce((s, k) => s + g.origin[3 * i + k] * g.velocity[3 * i + k], 0);
    assert.ok(out > 0);
    assert.ok(g.grain[3 * i + 2] > 100);
  }
});

test("its orbit line stays while Saturn is in focus", () => {
  const near = { focusId: 'saturn', cameraDistanceKm: 4e5, focusRadiusKm: 60268, focusHelioDistanceKm: 1e7 };
  assert.equal(orbitOpacityFactor({ id: 'enceladus', ...near }), 1);
  assert.ok(orbitOpacityFactor({ id: 'mars', ...near }) < 0.05);
});

test('arrival view: the asked angle from the Sun and latitude', () => {
  const pole = [0, 1, 0];
  const dir = arrivalFromSun([1, 0, 0], pole, { fromSunDeg: 125, latitudeDeg: -12 });
  assert.ok(Math.abs((Math.asin(dir[1]) * 180) / Math.PI + 12) < 1e-9);
  assert.ok(Math.abs(angleDeg([dir[0], 0, dir[2]], [1, 0, 0]) - 125) < 1e-9);
});
