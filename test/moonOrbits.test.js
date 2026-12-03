import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orbitOffsetKm, orbitNormal, orbitPeriodDays } from '../src/astro/moonOrbits.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { J2000_JD } from '../src/astro/time.js';
import { fitOrbit, fitBestShape } from '../scripts/lib/orbit-fit.mjs';
import { len, dot, unit, sub, assertClose } from './helpers.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Titan's, roughly: around Saturn, in Saturn's equator plane.
const ORBIT = { pole: [0.087642, 0.456745, 0.88527], aKm: 1_221_865, e: 0.0288, iDeg: 0.35,
  node: [28, -0.0014], peri: [164, 0.0015], lon: [328, 22.57697], wobble: null };
const SATURN_GM = 37940584.8;

// Phobos's, roughly (JPL's table), around Mars's pole: a lap in under 8 hours.
const PHOBOS = { pole: bodyOrientation('mars', J2000_JD).pole, aKm: 9376, e: 0.0151, iDeg: 1.076,
  node: [164.931, -0.43573], peri: [315.178, 0.87146], lon: [47.652, 1128.8446], wobble: null };
const MARS_GM = 42828.4;

test('each orbit keeps its own frame: the same answer, to the last bit, as a fresh copy of it', () => {
  const copy = (o) => ({ ...o, pole: [...o.pole] });
  for (const jd of [J2000_JD, 2461377.5]) {
    for (const orbit of [ORBIT, PHOBOS, ORBIT, PHOBOS]) {
      assert.deepEqual(orbitOffsetKm(orbit, jd), orbitOffsetKm(copy(orbit), jd));
      assert.deepEqual(orbitNormal(orbit, jd), orbitNormal(copy(orbit), jd));
    }
  }
});

/** An orbit's positions and speeds every 30 days from 1975 to 2035, as JPL Horizons gives them. */
function samplesOf(orbit) {
  const h = 30 / 86400; // speeds by central difference over ±30 s
  return Array.from({ length: 731 }, (_, k) => {
    const jd = 2442413.5 + 30 * k;
    const v = sub(orbitOffsetKm(orbit, jd + h), orbitOffsetKm(orbit, jd - h)).map((x) => x / 60);
    return { jd, r: orbitOffsetKm(orbit, jd), v };
  });
}

/** Fit an orbit to its own samples, given only what JPL's table would give. */
const fitTo = (orbit, gm, seed) =>
  fitOrbit({ samples: samplesOf(orbit), pole: orbit.pole, aKm: orbit.aKm, e: orbit.e, iDeg: orbit.iDeg, gm, seed });

test('a circle in the ecliptic runs counter-clockwise from the x axis', () => {
  const o = { pole: [0, 0, 1], aKm: 1000, e: 0, iDeg: 0, node: [0, 0], peri: [0, 0], lon: [0, 90], wobble: null };
  assertClose(orbitOffsetKm(o, J2000_JD), [1000, 0, 0], 1e-6);
  assertClose(orbitOffsetKm(o, J2000_JD + 1), [0, 1000, 0], 1e-6);
  assert.equal(orbitPeriodDays(o), 4);
});

test('the distance stays between closest and farthest, in the tilted plane', () => {
  for (let d = 0; d < 40; d += 0.7) {
    const p = orbitOffsetKm(ORBIT, J2000_JD + d);
    assert.ok(len(p) > ORBIT.aKm * (1 - ORBIT.e) - 1 && len(p) < ORBIT.aKm * (1 + ORBIT.e) + 1);
    assert.ok(Math.abs(dot(unit(p), orbitNormal(ORBIT, J2000_JD + d))) < 1e-9);
  }
});

test('a backwards orbit (tilt over 90°) runs clockwise seen from the pole', () => {
  const o = { ...ORBIT, iDeg: 170 };
  for (let d = 0; d < 40; d += 0.7) {
    const turn = cross(orbitOffsetKm(o, J2000_JD + d), orbitOffsetKm(o, J2000_JD + d + 0.01));
    assert.ok(dot(turn, o.pole) < 0, `day ${d}: turns counter-clockwise`);
    assert.ok(dot(orbitNormal(o, J2000_JD + d), o.pole) < 0, `day ${d}: normal toward the pole`);
  }
});

test('the position is finite in 1800 and in 2100', () => {
  for (const o of [ORBIT, { ...ORBIT, wobble: [12, 9000, 40] }, PHOBOS]) {
    for (const jd of [2378496.5, 2488069.5]) {
      const p = orbitOffsetKm(o, jd);
      assert.ok(p.every(Number.isFinite), `${p} at JD ${jd}`);
      assert.ok(len(p) > o.aKm * (1 - o.e) - 1 && len(p) < o.aKm * (1 + o.e) + 1, `${len(p)} km at JD ${jd}`);
      assert.ok(orbitNormal(o, jd).every(Number.isFinite));
    }
  }
});

test('the fit recovers an orbit from its own positions and speeds', () => {
  // The seeds are as coarse as JPL's table gives them, and without signs.
  const seed = { lon: 22.5, node: 0.0014, peri: 0.0015 };
  const { orbit, maxErrDeg } = fitTo({ ...ORBIT, wobble: [12, 9000, 40] }, SATURN_GM, seed);
  assert.ok(maxErrDeg < 0.05, `${maxErrDeg}° off`);
  assert.ok(Math.abs(orbit.lon[1] - 22.57697) < 1e-5, `${orbit.lon[1]}°/day`);
  assert.ok(orbit.node[1] < 0 && orbit.peri[1] > 0, `node ${orbit.node[1]}, peri ${orbit.peri[1]}°/day`);
  assert.ok(Math.abs(orbit.wobble[0] - 12) < 0.5, `wobble ${orbit.wobble}`);
});

test('a swing that only looks slow in the fitted samples is not taken for a wobble', () => {
  // 59.39 days: seen every 60 days (the fitted samples) it looks like a slow
  // 5800-day wave, but at the held-back dates between it runs the other way.
  // As a wobble it would double the error; left out, the line is off by about its 3°.
  const swinging = { ...ORBIT, wobble: [3, 1 / (1 / 60 + 1 / 5800), 40] };
  const { orbit, maxErrDeg } = fitTo(swinging, SATURN_GM, { lon: 22.5, node: 0.0014, peri: 0.0015 });
  assert.equal(orbit.wobble, null);
  assert.ok(maxErrDeg < 3.5, `${maxErrDeg}° off`);
});

test('an orbit takes the shape of the fitted years where the table\'s fits worse', () => {
  // The table says e 0.3, tilt 25°; over these years the moon keeps to e 0.15, tilt 20°.
  const real = { ...ORBIT, e: 0.15, iDeg: 20 };
  const given = { samples: samplesOf(real), pole: real.pole, aKm: real.aKm, gm: SATURN_GM, seed: { lon: 22.5, node: 0.0014, peri: 0.0015 } };
  const tableShape = fitOrbit({ ...given, e: 0.3, iDeg: 25 });
  const best = fitBestShape({ ...given, e: 0.3, iDeg: 25 });
  assert.equal(best.shapeFrom, 'average');
  assert.ok(Math.abs(best.orbit.e - 0.15) < 0.001 && Math.abs(best.orbit.iDeg - 20) < 0.05, `e ${best.orbit.e}, tilt ${best.orbit.iDeg}`);
  assert.ok(best.maxErrDeg < 0.1, `${best.maxErrDeg}° off`);
  assert.ok(best.maxErrDeg < tableShape.maxErrDeg, `${best.maxErrDeg}° against ${tableShape.maxErrDeg}° with the table's shape`);
});

test('the table\'s shape is kept where the speeds mislead the average, and on a tie', () => {
  // Like Pluto's small moons seen from Pluto: a fast swing of the centre (here 3%
  // of the moon's speed, every 6.4 days) makes the speeds, and so the average e, wrong.
  const samples = samplesOf(ORBIT).map((s, k) => {
    const turn = (2 * Math.PI * 30 * k) / 6.387, push = 0.03 * len(s.v);
    return { ...s, v: [s.v[0] + push * Math.cos(turn), s.v[1] + push * Math.sin(turn), s.v[2]] };
  });
  const given = { pole: ORBIT.pole, aKm: ORBIT.aKm, e: ORBIT.e, iDeg: ORBIT.iDeg, gm: SATURN_GM, seed: { lon: 22.5, node: 0.0014, peri: 0.0015 } };
  const swung = fitBestShape({ ...given, samples });
  assert.equal(swung.shapeFrom, 'table');
  assert.equal(swung.orbit.e, ORBIT.e);
  // Exact states average to the table's own shape: the same fit, and the table keeps it.
  assert.equal(fitBestShape({ ...given, samples: samplesOf(ORBIT) }).shapeFrom, 'table');
});

test('a fast inner moon whose lap time is known to four digits is still unwrapped', () => {
  // Off by 0.74°/day, the seed lap drifts 22° between samples 30 days apart.
  const seed = { lon: 360 / 0.3187, node: 0.43573, peri: 0.87146 };
  const { orbit, maxErrDeg } = fitTo(PHOBOS, MARS_GM, seed);
  assert.ok(Math.abs(orbit.lon[1] - 1128.8446) < 1e-5, `${orbit.lon[1]}°/day`);
  assert.ok(maxErrDeg < 0.05, `${maxErrDeg}° off`);
});

test('a node turning a quarter lap between samples is not taken for its alias', () => {
  // Like Pan's. Every 30 days −93° looks just like +267°: both lines fit, and the seed's size decides.
  for (const rate of [-3.1, 3.1]) {
    const fast = { ...PHOBOS, node: [164.931, rate] };
    const { orbit } = fitTo(fast, MARS_GM, { lon: 360 / 0.3187, node: 3.1, peri: 0.87146 });
    assert.ok(Math.abs(orbit.node[1] - rate) < 1e-4, `node ${orbit.node[1]}°/day, not ${rate}`);
  }
});

test('the fit follows a backwards orbit too', () => {
  const backwards = { ...ORBIT, iDeg: 165, node: [28, 0.0014], peri: [164, -0.0015] };
  const { orbit, maxErrDeg } = fitTo(backwards, SATURN_GM, { lon: 22.5, node: 0.0014, peri: 0.0015 });
  assert.ok(orbit.lon[1] > 0 && orbit.node[1] > 0 && orbit.peri[1] < 0, `${orbit.lon}, ${orbit.node}, ${orbit.peri}`);
  assert.ok(maxErrDeg < 0.05, `${maxErrDeg}° off`);
});

test('a round, flat orbit gets no node and no closest point', () => {
  // With none, the closest point sits on the x axis, which moves the moon by up
  // to 4e·sin(ϖ/2) radians: 0.06° for this one's, about 40° on; 0.11° at 180°.
  const round = { ...ORBIT, e: 0.0005, iDeg: 0.01, peri: [40, 0.0015] };
  const { orbit, maxErrDeg } = fitTo(round, SATURN_GM, { lon: 22.5, node: 0.0014, peri: 0.0015 });
  assert.deepEqual(orbit.node, [0, 0]);
  assert.deepEqual(orbit.peri, [0, 0]);
  assert.ok(maxErrDeg < 0.1, `${maxErrDeg}° off`);
});
