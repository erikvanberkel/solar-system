import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RE_KM, SUN_RADIUS_KM, MOON_MEAN_DISTANCE_KM, VIEWABLE, lerpLog, smoothstep,
  mapHeliocentricDistance, mapHeliocentric, sunRadiusKm, moonOffsetFactor, systemExtentKm,
  cameraDistanceAfterScaleStep, createScaleAnimator, mapNearEarth, mapNearPlanets, saturnSystemDistanceKm,
  plutoSystemDistanceKm, systemDistanceKm, mapMoon,
} from '../src/scale.js';
import { AU_KM, ELEMENTS, PLANET_IDS, heliocentricPositions } from '../src/astro/ephemeris.js';
import { moonOffsetKm } from '../src/astro/moons.js';

const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.abs(b);

test('constants', () => {
  assert.equal(RE_KM, 6371);
  assert.equal(SUN_RADIUS_KM, 695700);
  assert.equal(MOON_MEAN_DISTANCE_KM, 384400);
  assert.deepEqual(VIEWABLE, { sunRadiusKm: 25 * RE_KM, k: 52 * RE_KM, p: 0.6, moonDistanceKm: 5.5 * RE_KM });
});

test('true scale is identity', () => {
  assert.ok(near(mapHeliocentricDistance(AU_KM, 1), AU_KM));
  assert.ok(near(sunRadiusKm(1), SUN_RADIUS_KM));
  assert.ok(near(moonOffsetFactor(1), 1));
  const v = mapHeliocentric([3e8, -4e8, 1e7], 1);
  assert.ok(near(v[0], 3e8) && near(v[1], -4e8) && near(v[2], 1e7));
});

test('viewable values', () => {
  assert.ok(near(mapHeliocentricDistance(AU_KM, 0), 77 * RE_KM));
  assert.equal(sunRadiusKm(0), 25 * RE_KM);
  assert.ok(near(moonOffsetFactor(0), (5.5 * RE_KM) / 384400));
  assert.deepEqual(mapHeliocentric([0, 0, 0], 0), [0, 0, 0]);
  const v = mapHeliocentric([AU_KM, 0, 0], 0);
  assert.ok(near(v[0], 77 * RE_KM) && v[1] === 0 && v[2] === 0);
});

test('mapping is monotonic', () => {
  for (const t of [0, 0.5, 1]) {
    let prev = 0;
    for (let d = 1e5; d < 1e10; d *= 1.5) {
      const m = mapHeliocentricDistance(d, t);
      assert.ok(m > prev, `t=${t} d=${d}`);
      prev = m;
    }
  }
});

test('no orbit overlaps at t=0', () => {
  const frame = {
    mercury: 2439.7, venus: 6051.8, earth: 5.5 * RE_KM * (405500 / 384400) + 1737.4, mars: 3389.5,
    jupiter: 71492, saturn: 140220, uranus: 25559, neptune: 24764,
  };
  for (let k = 0; k < PLANET_IDS.length - 1; k++) {
    const a = PLANET_IDS[k], b = PLANET_IDS[k + 1];
    const aph = ELEMENTS[a].a[0] * (1 + ELEMENTS[a].e[0]) * AU_KM;
    const peri = ELEMENTS[b].a[0] * (1 - ELEMENTS[b].e[0]) * AU_KM;
    const outerEdgeA = mapHeliocentricDistance(aph, 0) + frame[a];
    const innerEdgeB = mapHeliocentricDistance(peri, 0) - frame[b];
    assert.ok(outerEdgeA < innerEdgeB, `${a} overlaps ${b}: ${outerEdgeA} >= ${innerEdgeB}`);
  }
});

test('mercury clear of the sun', () => {
  const peri = ELEMENTS.mercury.a[0] * (1 - ELEMENTS.mercury.e[0]) * AU_KM;
  assert.ok(mapHeliocentricDistance(peri, 0) - 2439.7 > 1.5 * sunRadiusKm(0));
});

test('moon orbit outside earth framing', () => {
  assert.ok(VIEWABLE.moonDistanceKm * (363300 / 384400) > 4 * RE_KM);
});

test('lerpLog and smoothstep', () => {
  assert.ok(near(lerpLog(1, 100, 0.5), 10));
  assert.equal(lerpLog(3, 7, 0), 3);
  assert.equal(lerpLog(3, 7, 1), 7);
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
});

test('system extent covers neptune', () => {
  assert.ok(near(systemExtentKm(1), 30.33 * AU_KM));
  assert.ok(systemExtentKm(0) < systemExtentKm(1));
});

test('camera keeps close-up size', () => {
  const R = 6378.1;
  const d = cameraDistanceAfterScaleStep({
    distanceKm: 3.5 * R, focusRadiusBefore: R, focusRadiusAfter: R,
    extentBefore: 430 * RE_KM, extentAfter: 430 * RE_KM * 1600,
  });
  assert.ok(near(d, 3.5 * R, 0.01), `d=${d}`);
});

test('camera keeps overview framing', () => {
  const E0 = 430 * RE_KM, E1 = E0 * 1600;
  const d = cameraDistanceAfterScaleStep({
    distanceKm: 2.2 * E0, focusRadiusBefore: 25 * RE_KM, focusRadiusAfter: 109 * RE_KM,
    extentBefore: E0, extentAfter: E1,
  });
  assert.ok(near(d, 2.2 * E1, 0.01), `d=${d}`);
});

test('camera keeps sun close-up size', () => {
  const Rb = 25 * RE_KM, Ra = 4.36 * Rb;
  const d = cameraDistanceAfterScaleStep({
    distanceKm: 3 * Rb, focusRadiusBefore: Rb, focusRadiusAfter: Ra,
    extentBefore: 430 * RE_KM, extentAfter: 430 * RE_KM * 1600,
  });
  assert.ok(near(d, 3 * Ra, 0.01), `d=${d}`);
});

test('animator eases, toggles and clamps dt', () => {
  const s = createScaleAnimator({ duration: 3 });
  assert.equal(s.t, 0);
  assert.equal(s.target, 0);
  assert.equal(s.animating, false);
  s.toggle();
  assert.equal(s.target, 1);
  for (let k = 0; k < 6; k++) s.tick(0.25); // 1.5 s
  assert.ok(Math.abs(s.t - 0.5) < 0.01, `t=${s.t}`);
  assert.equal(s.animating, true);
  const before = s.t;
  s.tick(10); // clamped to 0.25 s → progress +1/12
  assert.ok(Math.abs(s.t - smoothstep(0, 1, 0.5 + 0.25 / 3)) < 1e-9 && s.t > before);
  for (let k = 0; k < 20; k++) s.tick(0.25);
  assert.equal(s.t, 1);
  assert.equal(s.animating, false);
  s.set(0);
  assert.equal(s.target, 0);
  s.tick(0.25);
  assert.ok(s.t < 1);
});

test('the scale can be jumped to at once, mid-animation too', () => {
  const s = createScaleAnimator({ duration: 3 });
  s.set(1);
  s.tick(0.25);
  s.jump(0);
  assert.deepEqual([s.t, s.target, s.animating], [0, 0, false]);
  s.jump(1);
  assert.deepEqual([s.t, s.target, s.animating], [1, 1, false]);
  s.tick(0.25);
  assert.equal(s.t, 1);
});

test('mapNearEarth leaves a point near Earth at its true distance', () => {
  const p = [5000, 4000, 2000]; // 6,700 km from the centre: just after launch
  assert.deepEqual(mapNearEarth(p, 0), p);
});

test('mapNearEarth squeezes far points like the Moon', () => {
  const k = moonOffsetFactor(0);
  const l2 = [1.5e6, 0, 0];
  assert.ok(Math.abs(mapNearEarth(l2, 0)[0] - k * 1.5e6) < 1, `${mapNearEarth(l2, 0)[0]}`);
  const moon = [0, 384400, 0];
  assert.ok(Math.abs(mapNearEarth(moon, 0)[1] - k * 384400) < 1, 'crosses the Moon\'s orbit where the Moon is shown');
});

test('mapNearEarth keeps the direction and grows steadily with distance', () => {
  let prev = 0;
  for (let r = 6500; r < 2e6; r *= 1.01) {
    const q = mapNearEarth([r * 0.6, r * 0.8, 0], 0);
    const d = Math.hypot(...q);
    assert.ok(d > prev, `shrinks at ${r} km`);
    assert.ok(Math.abs(q[0] / d - 0.6) < 1e-12);
    prev = d;
  }
});

test('mapNearEarth is exact at true scale and in between moves smoothly', () => {
  const p = [3e5, -2e5, 1e4];
  assert.deepEqual(mapNearEarth(p, 1), p);
  const half = Math.hypot(...mapNearEarth(p, 0.5));
  assert.ok(half > Math.hypot(...mapNearEarth(p, 0)) && half < Math.hypot(...p));
});

const RS = 60268; // Saturn's equatorial radius, km

test('Saturn\'s system: true distances out past the rings and Enceladus', () => {
  // Cassini's last orbits dived between the rings and the planet, 1.03 radii out.
  for (const radii of [1.01, 1.03, 1.5, 2.33, 3, 3.5]) {
    assert.ok(near(saturnSystemDistanceKm(radii * RS), radii * RS), `${radii} radii`);
  }
  assert.ok(Math.abs(saturnSystemDistanceKm(238000) - 238000) < 0.02 * 238000, 'Enceladus within 2% of its distance');
});

test('Saturn\'s system: squeezed farther out, so Titan and the widest orbits stay near the planet', () => {
  const titan = saturnSystemDistanceKm(1221865) / RS;
  assert.ok(titan > 6 && titan < 9, `Titan's orbit shown ${titan} radii out (really 20.3)`);
  const far = saturnSystemDistanceKm(1.5e7) / RS; // beyond Cassini's farthest orbit
  assert.ok(far > 10 && far <= 12, `${far} radii`);
  assert.ok(saturnSystemDistanceKm(AU_KM) <= 14 * RS, 'still near the planet 1 AU out');
});

test('Saturn\'s system: the shown distance grows steadily with the true one', () => {
  let prev = 0;
  for (let r = 1.01 * RS; r < AU_KM; r *= 1.01) {
    const shown = saturnSystemDistanceKm(r);
    assert.ok(shown > prev, `at ${r} km`);
    // Never flattened out so much that orbits pile up on one another.
    if (prev > 0) assert.ok((shown - prev) / prev > 0.0003, `nearly flat at ${(r / RS).toFixed(1)} radii`);
    prev = shown;
  }
});

test('Pluto\'s system: true out past Charon and New Horizons\' flyby, held near Pluto farther out', () => {
  // Charon circles 19,600 km from Pluto's centre. New Horizons passed 13,700 km from
  // Pluto's centre and 29,400 km from Charon's; Pluto hid the Sun from it 48,000 to 57,000 km out.
  for (const km of [1200, 13676, 19596, 29432, 48150, 57000]) assert.equal(plutoSystemDistanceKm(km), km);
  const dayOut = plutoSystemDistanceKm(1.19e6); // a day before the flyby
  assert.ok(dayOut > 60000 && dayOut < 150000, `a day out: shown ${dayOut} km out`);
  assert.ok(plutoSystemDistanceKm(AU_KM) < 300000, 'still near Pluto 1 AU out');
  let prev = 0;
  for (let r = 1000; r < 6 * AU_KM; r *= 1.01) {
    const shown = plutoSystemDistanceKm(r);
    assert.ok(shown > prev, `at ${r} km`);
    prev = shown;
  }
});

test('mapNearPlanets: an anchor can give its own shown distance, as Saturn\'s system does', () => {
  const saturn = [1.2e9, -4e8, 2e7];
  const anchor = { posKm: saturn, radiusKm: RS, shownKm: saturnSystemDistanceKm };
  for (const offset of [[90000, 20000, 5000], [800000, -900000, 300000], [-4e6, 2e6, 1e6]]) {
    const p = saturn.map((x, k) => x + offset[k]);
    const r = Math.hypot(...offset);
    const shown = mapNearPlanets(p, 0, [anchor]);
    const rel = shown.map((x, k) => x - mapHeliocentric(saturn, 0)[k]);
    assert.ok(Math.abs(Math.hypot(...rel) - saturnSystemDistanceKm(r)) < 1e-4 * r, `${r} km shown ${Math.hypot(...rel)}`);
    const cos = rel.reduce((s, x, k) => s + x * offset[k], 0) / (Math.hypot(...rel) * r);
    assert.ok(cos > 0.99999, 'in its true direction');
    assert.deepEqual(mapNearPlanets(p, 1, [anchor]), mapHeliocentric(p, 1));
  }
});

test('each system is true close in and never shrinks farther out', () => {
  for (const [id, trueTo, far] of [['jupiter', 425000, 2.5e7], ['uranus', 130000, 2.1e7], ['neptune', 356000, 5.1e7], ['pluto', 20000, 70000], ['saturn', 200000, 2.8e7]]) {
    assert.equal(systemDistanceKm(id, trueTo), trueTo);
    let last = 0;
    for (let r = 1e4; r <= far; r *= 1.07) { const s = systemDistanceKm(id, r); assert.ok(s > last); last = s; }
  }
  assert.equal(systemDistanceKm('venus', 23457), null);
  assert.equal(systemDistanceKm('earth', 384400), null);
});

test("Mercury's surroundings are true out past MESSENGER's orbit, and stay near the planet", () => {
  // MESSENGER's orbit reached 15,300 km above the surface: 17,700 km from the centre.
  for (const r of [2440, 2640, 9000, 17700]) assert.equal(systemDistanceKm('mercury', r), r);
  let last = 0;
  for (let r = 2440; r <= 2e8; r *= 1.07) { const s = systemDistanceKm('mercury', r); assert.ok(s > last); last = s; }
  assert.ok(systemDistanceKm('mercury', 1.5e8) < 80000);
});

test("Jupiter's big moons stay clearly apart, and its farthest moon near the planet", () => {
  const [io, europa, ganymede, callisto] = [421800, 671100, 1070400, 1882700].map((r) => systemDistanceKm('jupiter', r));
  assert.ok(europa - io > 40000 && ganymede - europa > 40000 && callisto - ganymede > 40000);
  assert.ok(callisto < 650000 && systemDistanceKm('jupiter', 2.42e7) < 800000);
});

test("Uranus's and Neptune's systems stay near their planets", () => {
  const [miranda, ariel, umbriel, titania, oberon] = [129900, 190900, 266000, 436300, 583500].map((r) => systemDistanceKm('uranus', r));
  assert.ok(oberon < 320000);
  assert.ok(ariel - miranda > 20000 && umbriel - ariel > 20000 && titania - umbriel > 20000 && oberon - titania > 20000);
  assert.ok(systemDistanceKm('uranus', 2.04e7) < 620000);
  assert.ok(systemDistanceKm('neptune', 5.07e7) < 750000);
});

test('Io, Triton and Charon are shown where they were', () => {
  const planetKm = { jupiter: [4.1e8, 3.2e8, -1e7], neptune: [-2.5e9, -3.5e9, 8e7], pluto: [2.0e9, -4.6e9, -5e8] };
  for (const [id, r] of [['jupiter', 421800], ['neptune', 354800], ['pluto', 19600]]) {
    const pk = planetKm[id];
    for (const dir of [[1, 0, 0], [0, 1, 0], [0.6, -0.48, 0.64]]) {
      const offset = dir.map((x) => x * r);
      const shown = mapMoon(id, pk, offset, 0);
      const plain = mapHeliocentric(pk, 0).map((x, k) => x + offset[k]);
      assert.ok(Math.hypot(...shown.map((x, k) => x - plain[k])) < 1, `${id} at t = 0`);
      const trueAt = mapMoon(id, pk, offset, 1);
      assert.ok(Math.hypot(...trueAt.map((x, k) => x - pk[k] - offset[k])) < 1e-3, `${id} at t = 1`);
    }
  }
});

test('a far moon moves smoothly between the scales', () => {
  const pk = [4.1e8, 3.2e8, -1e7];
  const offset = [2e7, 0, 0];
  let last = 0;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const m = mapMoon('jupiter', pk, offset, t);
    assert.ok(m.every(Number.isFinite));
    const d = Math.hypot(...m.map((x, k) => x - mapHeliocentric(pk, t)[k]));
    assert.ok(d > last, `distance grows at t = ${t}`);
    last = d;
  }
});

test('Mars\'s system is true out past Deimos', () => {
  for (const r of [100, 3396, 9376, 23463, 30000]) assert.equal(systemDistanceKm('mars', r), r);
  let last = 30000;
  for (const r of [31000, 100000, 1e6, 1e8]) {
    const s = systemDistanceKm('mars', r);
    assert.ok(s > last && s < r, `grows, below r, at ${r}`);
    last = s;
  }
});

test('Phobos and Deimos are shown where they were before Mars had a scale of its own', () => {
  for (const jd of [2459000.5, 2461375.5]) {
    const marsKm = heliocentricPositions(jd).mars;
    for (const id of ['phobos', 'deimos']) {
      const offset = moonOffsetKm(id, jd);
      for (const t of [0, 0.3, 0.7, 1]) {
        const shown = mapMoon('mars', marsKm, offset, t);
        const old = mapHeliocentric(marsKm, t).map((x, k) => x + offset[k]);
        assert.ok(Math.hypot(...shown.map((x, k) => x - old[k])) < 1, `${id} at t = ${t}`);
      }
    }
  }
});
