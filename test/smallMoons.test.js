import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, BODY_BY_ID, SMALL_MOONS, moonsOf } from '../src/data/bodies.js';
import { MOON_CATALOG } from '../src/data/moonCatalog.js';
import { moonOffsetKm } from '../src/astro/moons.js';
import { mapMoon } from '../src/scale.js';
import { smallMoonCard, smallMoonLiveRows } from '../src/ui/moonCard.js';

test('every moon is a body: 21 major, the rest small', () => {
  assert.equal(SMALL_MOONS.length, MOON_CATALOG.length - 21);
  for (const m of SMALL_MOONS) assert.equal(BODY_BY_ID[m.id], m);
  assert.equal(BODIES.length, 31);
  assert.equal(new Set([...BODIES, ...SMALL_MOONS].map((b) => b.id)).size, 31 + SMALL_MOONS.length);
});
test('a moon of unknown size still has a size to draw and frame', () => {
  for (const m of SMALL_MOONS) assert.ok(m.radiusKm > 0 && m.frameFactor * m.frameRadiusKm > 0);
});
test('moonsOf gives a planet\'s moons nearest first', () => {
  const { major, small } = moonsOf('saturn');
  assert.deepEqual(major.map((b) => b.id), ['mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus']);
  assert.equal(small.length, MOON_CATALOG.filter((m) => m.planet === 'saturn').length - 7);
  for (let i = 1; i < small.length; i++) assert.ok(small[i - 1].catalog.orbit.aKm <= small[i].catalog.orbit.aKm);
  assert.deepEqual(moonsOf('earth').small, []);
  assert.deepEqual(moonsOf('venus'), { major: [], small: [] });
});
test('a small moon\'s place can be worked out, in both scales', () => {
  const planetKm = [1.4e9, 0, 0];
  for (const m of SMALL_MOONS) {
    const off = moonOffsetKm(m.id, 2461000);
    assert.ok(off.every(Number.isFinite), m.id);
    for (const t of [0, 1]) assert.ok(mapMoon(m.parent, planetKm, off, t).every(Number.isFinite), `${m.id} at ${t}`);
  }
});
test('a card says only what is known, and how', () => {
  const card = (over) => smallMoonCard({ ...BODY_BY_ID['s-2019-s-41'], catalog: { ...BODY_BY_ID['s-2019-s-41'].catalog, ...over } });
  const row = (c, label) => c.facts.find(([k]) => k === label)?.[1];
  assert.match(row(card({ radiusKm: 1.5, radiusFrom: 'estimated' }), 'Diameter'), /^about 3 km \(estimated from its brightness\)$/);
  assert.equal(row(card({ radiusKm: null, radiusFrom: null }), 'Diameter'), 'not measured');
  assert.match(row(card({}), 'Orbit'), /around Saturn\), backwards$/);
  assert.equal(row(card({ group: null }), 'Family'), undefined);
  assert.equal(row(card({}), 'Family'), 'Norse group');
  assert.match(card({}).description, /never been seen up close; the shape shown is made up\.$/);
  assert.match(card({}).description, /^One of Saturn's outer moons, a captured body circling backwards, 24\.5 million km out\./);
  assert.match(card({ radiusKm: 20, radiusFrom: 'measured', iDeg: 0 }).description, /Spacecraft have photographed it; the shape shown here is not its own\.$/);
  assert.equal(row(card({}), 'Discovered'), '2019, announced 2025 · E.J. Ashton, B.J. Gladman, J.-M. Petit, M. Alexandersen, W.C. Fraser, S.M. Lawler, J.J. Kavelaars');
  assert.equal(row(card({ discovered: { year: 1990, announced: 1990, by: null } }), 'Discovered'), '1990');
  assert.equal(row(card({ discovered: { year: null, announced: null, by: null } }), 'Discovered'), undefined);
  assert.equal(row(card({}), 'From Saturn'), '24.5 million km on average');
  assert.match(row(card({}), 'Orbit shape'), /^eccentricity 0\.26 · tilted 157\.1°$/);
  assert.ok(!card({}).facts.some(([k]) => ['Mass', 'Gravity', 'Mean temp.'].includes(k)));
  assert.equal(card({}).legend, null);
});
test('a moon whose place is not pinned down says so', () => {
  assert.deepEqual(smallMoonLiveRows({ catalog: { placeKnown: false } }), [['Place along its orbit', 'not known']]);
  assert.deepEqual(smallMoonLiveRows({ catalog: { placeKnown: true } }), []);
});
