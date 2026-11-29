import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEYSERS, RISING, geyserFrame, geyserGrains, grainPlace, geysersInDaylight } from '../src/astro/triton.js';
import { moonOffsetKm, periodDays } from '../src/astro/moons.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { angleDeg, len, sub, dot, assertClose } from './helpers.js';

// JPL Horizons: Triton from Neptune's centre, ecliptic J2000 km, by Julian date (TDB).
const REF = [
  [2447763.5, [1.368414844034221e5, -1.880053228676342e5, -2.679815289524165e5]],
  [2457000.5, [2.878309442924635e5, 2.048570578510818e5, -3.221724749247429e4]],
  [2461041.5, [-2.845866431494902e5, -3.02173206486218e4, 2.096073948503085e5]],
  [2461043.0, [1.09862427751668e5, 2.906614377763747e5, 1.710942127168545e5]],
  [2461044.5, [2.773439029753811e5, 1.096579853578673e4, -2.209797438662914e5]],
  [2461406.5, [-1.580573993343995e5, 1.585729273787789e5, 2.75130188127354e5]],
];

test('Triton within 0.1° and 100 km of Horizons', () => {
  for (const [jd, ref] of REF) {
    const p = moonOffsetKm('triton', jd);
    assert.ok(angleDeg(p, ref) < 0.1, `${jd}: off by ${angleDeg(p, ref).toFixed(3)}°`);
    assert.ok(Math.abs(len(p) - len(ref)) < 100, `${jd}: distance off by ${len(p) - len(ref)} km`);
  }
});

test('it keeps one face to Neptune, goes round backwards and is placed with it', () => {
  assert.ok(Math.abs(periodDays('triton') - 5.877) < 0.001);
  const [jd] = REF[2];
  const p = heliocentricPositions(jd);
  assertClose(sub(p.triton, p.neptune), moonOffsetKm('triton', jd), 1e-3);
  assert.ok(angleDeg(bodyOrientation('triton', jd).meridian, moonOffsetKm('triton', jd).map((x) => -x)) < 0.1);
  // Neptune spins about its north pole; Triton orbits the other way round it.
  const a = moonOffsetKm('triton', jd);
  const b = moonOffsetKm('triton', jd + 0.5);
  const turn = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  assert.ok(dot(turn, bodyOrientation('neptune', jd).pole) < 0);
});

test('geyser frames are square, with west against the direction of east', () => {
  for (const g of GEYSERS) {
    const { up, west, north } = geyserFrame(g);
    for (const v of [up, west, north]) assert.ok(Math.abs(len(v) - 1) < 1e-9);
    assert.ok(Math.abs(dot(up, west)) < 1e-9 && Math.abs(dot(up, north)) < 1e-9 && Math.abs(dot(west, north)) < 1e-9);
    assert.ok(north[1] > 0, 'north points toward the pole');
    assert.ok(up[1] < 0, 'in the south');
  }
  // At longitude 0, east is toward −z, so west is toward +z.
  assertClose(geyserFrame({ lat: 0, lonE: 0 }).west, [0, 0, 1], 1e-12);
});

test('a grain rises up the column, then drifts level downwind', () => {
  const g = GEYSERS[0];
  const still = [0, 0];
  assertClose(Object.values(grainPlace(g, 0, still)), [0, 0, 0], 1e-12);
  const top = grainPlace(g, RISING, still);
  assertClose([top.height, top.downwind], [g.heightKm, 0], 1e-9);
  const end = grainPlace(g, 1, still);
  assertClose([end.height, end.downwind], [g.heightKm, g.trailKm], 1e-9);
  assert.ok(g.trailKm > 100);
});

test('geyser grains', () => {
  const { count, grain } = geyserGrains({ perGeyser: 100 });
  assert.equal(count, 100 * GEYSERS.length);
  for (let i = 0; i < count; i++) {
    const [which, start, across, upward] = grain.subarray(4 * i, 4 * i + 4);
    assert.ok(Number.isInteger(which) && which < GEYSERS.length);
    assert.ok(start >= 0 && start <= 1 && Math.abs(across) <= 1 && Math.abs(upward) <= 1);
  }
});

test('in August 1989 both geysers had the Sun up all day; now they have nights', () => {
  const lit = (from) => Array.from({ length: 48 }, (_, k) => geysersInDaylight(from + (k / 48) * periodDays('triton')).length);
  assert.ok(lit(2447763.5).every((n) => n === 2));
  const now = lit(2461374.5);
  assert.ok(now.includes(2) && now.some((n) => n < 2));
});
