import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemOf, moonShows } from '../src/scene/inSystem.js';
import { BODY_BY_ID, CATALOG_BY_ID } from '../src/data/bodies.js';

// systemOf and moonShows look moons up as bodies only.
test('every moon of the catalogue is a body circling its planet', () => {
  for (const [id, { planet }] of Object.entries(CATALOG_BY_ID)) assert.equal(BODY_BY_ID[id]?.parent, planet, id);
});

test('systemOf: a moon gives its planet, a planet with moons itself, others null', () => {
  assert.equal(systemOf('io'), 'jupiter');
  assert.equal(systemOf('moon'), 'earth');
  assert.equal(systemOf('s-2019-s-41'), 'saturn');
  assert.equal(systemOf('saturn'), 'saturn');
  assert.equal(systemOf('pluto'), 'pluto');
  for (const id of ['sun', 'mercury', 'venus', 'cassini', 'nothing']) assert.equal(systemOf(id), null);
});

test('a moon shows for its planet, its sister moons and itself', () => {
  const far = { focusToPlanetKm: 1e9, moonToPlanetKm: 4e5 };
  for (const focusId of ['jupiter', 'io', 'europa']) assert.ok(moonShows({ moonId: 'europa', focusId, ...far }));
  for (const focusId of ['sun', 'saturn', 'titan', 'earth']) assert.ok(!moonShows({ moonId: 'europa', focusId, ...far }));
});

test('a small moon in focus counts as its planet\'s system', () => {
  const far = { focusToPlanetKm: 1e9, moonToPlanetKm: 4e5 };
  assert.ok(moonShows({ moonId: 'titan', focusId: 's-2019-s-41', ...far }));
  assert.ok(!moonShows({ moonId: 'europa', focusId: 's-2019-s-41', ...far }));
});

test('a spacecraft counts while it is near the planet', () => {
  assert.ok(moonShows({ moonId: 'titan', focusId: 'cassini', focusToPlanetKm: 2e6, moonToPlanetKm: 1.2e6 }));
  assert.ok(!moonShows({ moonId: 'titan', focusId: 'cassini', focusToPlanetKm: 3e6, moonToPlanetKm: 1.2e6 }));
});

test('a body that is not in the system never counts by distance', () => {
  assert.ok(!moonShows({ moonId: 'titan', focusId: 'sun', focusToPlanetKm: 1, moonToPlanetKm: 1.2e6 }));
});

test('the Moon shows from Earth and from nowhere else', () => {
  const far = { focusToPlanetKm: 1e9, moonToPlanetKm: 3.8e5 };
  for (const focusId of ['earth', 'moon']) assert.ok(moonShows({ moonId: 'moon', focusId, ...far }));
  for (const focusId of ['sun', 'mars', 'jupiter', 'io']) assert.ok(!moonShows({ moonId: 'moon', focusId, ...far }));
});
