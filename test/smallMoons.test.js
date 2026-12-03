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
const row = (c, label) => c.facts.find(([k]) => k === label)?.[1];

test('a card says only what is known, and how', () => {
  const entry = BODY_BY_ID['s-2019-s-41'].catalog;
  const card = (over) => smallMoonCard({ ...BODY_BY_ID['s-2019-s-41'], catalog: { ...entry, ...over } });
  assert.match(row(card({ radiusKm: 1.5, radiusFrom: 'estimated' }), 'Diameter'), /^about 3 km \(estimated from its brightness\)$/);
  assert.equal(row(card({ radiusKm: null, radiusFrom: null }), 'Diameter'), 'not measured');
  assert.match(row(card({}), 'Orbit'), /around Saturn\), backwards$/);
  assert.equal(row(card({ group: null }), 'Family'), undefined);
  assert.equal(row(card({}), 'Family'), 'Norse group');
  assert.match(card({}).description, /never been seen up close; the shape shown is made up\.$/);
  assert.match(card({}).description, /^One of Saturn's outer moons, a captured body circling backwards, 24\.5 million km out\./);
  assert.equal(
    card({ radiusKm: 20, radiusFrom: 'measured', orbit: { ...entry.orbit, iDeg: 0 } }).description,
    'One of Saturn\'s outer moons, 24.5 million km out. Spacecraft have photographed it; the shape shown here is not its own.',
  );
  assert.equal(row(card({}), 'Discovered'), '2019, announced 2025 · E.J. Ashton, B.J. Gladman, J.-M. Petit, M. Alexandersen, W.C. Fraser, S.M. Lawler, J.J. Kavelaars');
  assert.equal(row(card({ discovered: { year: 1990, announced: 1990, by: null } }), 'Discovered'), '1990');
  assert.equal(row(card({ discovered: { year: null, announced: null, by: null } }), 'Discovered'), undefined);
  // The live row "From Saturn" says how far it is now; this one is the orbit's.
  assert.equal(row(card({}), 'Mean distance'), '24.5 million km');
  assert.equal(row(card({}), 'From Saturn'), undefined);
  assert.match(row(card({}), 'Orbit shape'), /^eccentricity 0\.26 · tilted 157\.1°$/);
  assert.ok(!card({}).facts.some(([k]) => ['Mass', 'Gravity', 'Mean temp.'].includes(k)));
  assert.equal(card({}).legend, null);
});

test('an inner moon whose size is estimated is not said to be unseen, nor sized by its brightness', () => {
  const telesto = smallMoonCard(BODY_BY_ID.telesto);
  assert.equal(row(telesto, 'Diameter'), 'about 25 km');
  assert.equal(telesto.description, 'One of Saturn\'s inner moons, 295,000 km out. The shape shown is made up.');
});

test('an outer moon whose size is estimated says it is estimated from its brightness and never seen up close', () => {
  const caliban = smallMoonCard(BODY_BY_ID.caliban);
  assert.match(row(caliban, 'Diameter'), /^about \d+ km \(estimated from its brightness\)$/);
  assert.match(caliban.description, /^One of Uranus's outer moons, a captured body circling backwards, .* out\. It has never been seen up close; the shape shown is made up\.$/);
});

test('a measured moon says it was photographed', () => {
  const pan = smallMoonCard(BODY_BY_ID.pan);
  assert.equal(row(pan, 'Diameter'), '28 km');
  assert.equal(pan.description, 'One of Saturn\'s inner moons, 133,600 km out. Spacecraft have photographed it; the shape shown here is not its own.');
});

test('a moon of unknown size says the size shown is made up too', () => {
  for (const id of ['s-2023-s-56', 's-2009-s-2']) {
    const card = smallMoonCard(BODY_BY_ID[id]);
    assert.equal(row(card, 'Diameter'), 'not measured', id);
    assert.match(card.description, /\. Its size has not been measured, so the size and shape shown are made up\.$/, id);
    assert.doesNotMatch(card.description, /never been seen/, id);
  }
});

test('only an outer moon with an estimated size is said to be unseen, or sized by its brightness', () => {
  for (const m of SMALL_MOONS) {
    const card = smallMoonCard(m);
    const outerEstimate = /'s outer moons/.test(card.description) && m.catalog.radiusFrom === 'estimated';
    assert.equal(/never been seen up close/.test(card.description), outerEstimate, m.id);
    assert.equal(/estimated from its brightness/.test(row(card, 'Diameter')), outerEstimate, m.id);
  }
});
test('a moon whose place is not pinned down says so', () => {
  assert.deepEqual(smallMoonLiveRows({ catalog: { placeKnown: false } }), [['Place along its orbit', 'not known']]);
  assert.deepEqual(smallMoonLiveRows({ catalog: { placeKnown: true } }), []);
});
