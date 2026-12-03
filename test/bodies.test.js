import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BODIES, BODY_BY_ID, MAJOR_MOON_IDS, CATALOG_BY_ID } from '../src/data/bodies.js';
import { MOON_CATALOG } from '../src/data/moonCatalog.js';
import { orbitPeriodDays } from '../src/astro/moonOrbits.js';
import { PLANET_IDS } from '../src/astro/ephemeris.js';

test('bodies are the Sun, the planets, Pluto and their moons in UI order', () => {
  assert.deepEqual(BODIES.map((b) => b.id), ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'phobos', 'deimos', 'jupiter', 'io', 'europa', 'ganymede', 'callisto', 'saturn', 'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus', 'uranus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'neptune', 'triton', 'pluto', 'charon']);
  for (const id of ['sun', 'moon', 'io', 'enceladus', 'titan', 'triton', 'pluto', 'charon', ...PLANET_IDS]) assert.equal(BODY_BY_ID[id].id, id);
  for (const id of ['enceladus', 'titan']) assert.equal(BODY_BY_ID[id].parent, 'saturn');
  assert.equal(BODY_BY_ID.pluto.parent, 'sun');
  assert.equal(BODY_BY_ID.charon.parent, 'pluto');
});

test('the 21 major moons are bodies, each under the planet the catalogue gives', () => {
  assert.deepEqual(MAJOR_MOON_IDS, ['moon', 'phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto', 'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'triton', 'charon']);
  for (const id of MAJOR_MOON_IDS) {
    assert.equal(CATALOG_BY_ID[id].id, id);
    assert.equal(BODY_BY_ID[id].parent, CATALOG_BY_ID[id].planet, id);
    assert.equal(BODY_BY_ID[id].type, `Moon of ${BODY_BY_ID[CATALOG_BY_ID[id].planet].name}`, id);
  }
  assert.equal(Object.keys(CATALOG_BY_ID).length, MOON_CATALOG.length);
});

test('the planets\' moon counts are counted from the catalogue', () => {
  for (const p of ['earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']) {
    assert.equal(BODY_BY_ID[p].facts.moons, MOON_CATALOG.filter((m) => m.planet === p).length);
  }
});

test('a new major moon\'s mass and gravity follow from JPL\'s numbers', () => {
  assert.ok(Math.abs(BODY_BY_ID.europa.facts.gravity - 1.315) < 0.01);
  assert.ok(Math.abs(BODY_BY_ID.ganymede.facts.massEarths - 0.0248) < 0.0003);
});

test('a new major moon is built from its catalogue entry', () => {
  const temps = {
    phobos: -40, deimos: -40, europa: -160, ganymede: -163, callisto: -139, mimas: -209, tethys: -187, dione: -186,
    rhea: -197, iapetus: -163, miranda: -213, ariel: -213, umbriel: -198, titania: -203, oberon: -198,
  };
  for (const [id, meanTempC] of Object.entries(temps)) {
    const b = BODY_BY_ID[id];
    const m = CATALOG_BY_ID[id];
    assert.equal(b.name, m.name);
    assert.equal(b.radiusKm, m.radiusKm);
    assert.equal(b.hotkey, null);
    assert.deepEqual(b.textures, { map: { lo: `2k/1k_${id}.jpg` } });
    assert.equal(b.facts.massEarths, m.gmKm3S2 / 398600.4418);
    assert.ok(Math.abs(b.facts.gravity - (1000 * m.gmKm3S2) / m.radiusKm ** 2) <= 0.0005 + 1e-12, `${id} gravity`);
    assert.equal(b.facts.gravity, Number(b.facts.gravity.toFixed(3)), `${id} gravity to 3 decimals`);
    assert.equal(b.facts.orbitDays, orbitPeriodDays(m.orbit));
    assert.equal(b.facts.rotationHours, 24 * b.facts.orbitDays);
    assert.equal(b.facts.tiltDeg, 0);
    assert.equal(b.facts.moons, 0);
    assert.equal(b.facts.meanTempC, meanTempC, id);
    assert.equal(b.frameFactor, ['phobos', 'deimos'].includes(id) ? 4 : 3.5, id);
    assert.equal(b.frameRadiusKm, b.equatorialRadiusKm);
    if (!['phobos', 'deimos'].includes(id)) {
      assert.deepEqual([b.equatorialRadiusKm, b.sideRadiusKm, b.polarRadiusKm], [m.radiusKm, m.radiusKm, m.radiusKm], id);
    }
  }
  // Mars's moons are lumps: longest toward Mars, shortest from pole to pole.
  const radii = (b) => [b.equatorialRadiusKm, b.sideRadiusKm, b.polarRadiusKm];
  assert.deepEqual(radii(BODY_BY_ID.phobos), [13.0, 11.4, 9.1]);
  assert.deepEqual(radii(BODY_BY_ID.deimos), [7.8, 6.0, 5.1]);
  assert.equal(BODY_BY_ID.europa.facts.orbitDays.toFixed(3), '3.551');
});

test('every texture file exists', () => {
  for (const b of BODIES) {
    const sets = [...Object.values(b.textures), ...(b.rings ? [b.rings.texture] : [])];
    for (const set of sets) {
      for (const path of [set.lo, set.hi].filter(Boolean)) {
        assert.ok(existsSync(`textures/${path}`), `${b.id}: textures/${path} missing`);
      }
    }
  }
});

test('hotkeys are unique', () => {
  const keys = BODIES.map((b) => b.hotkey).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(PLANET_IDS.map((id) => BODY_BY_ID[id].hotkey), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.equal(BODY_BY_ID.moon.hotkey, 'm');
  assert.equal(BODY_BY_ID.enceladus.hotkey, 'e');
  assert.equal(BODY_BY_ID.io.hotkey, 'i');
  assert.equal(BODY_BY_ID.triton.hotkey, 'r');
  assert.equal(BODY_BY_ID.pluto.hotkey, '9');
  assert.equal(BODY_BY_ID.charon.hotkey, 'k');
});

test('facts are complete numbers', () => {
  const fields = ['massEarths', 'gravity', 'rotationHours', 'orbitDays', 'tiltDeg', 'moons', 'meanTempC'];
  for (const b of BODIES) {
    for (const f of fields) assert.equal(typeof b.facts[f], 'number', `${b.id}.${f}`);
    for (const f of ['radiusKm', 'equatorialRadiusKm', 'polarRadiusKm', 'frameRadiusKm', 'frameFactor']) {
      assert.ok(b[f] > 0, `${b.id}.${f}`);
    }
    assert.ok(typeof b.description === 'string' && b.description.length > 20, `${b.id} description`);
    assert.match(b.color, /^#[0-9a-f]{6}$/);
  }
});

test('key physical values', () => {
  assert.equal(BODY_BY_ID.earth.equatorialRadiusKm, 6378.1);
  assert.equal(BODY_BY_ID.saturn.frameRadiusKm, 140220);
  assert.equal(BODY_BY_ID.saturn.frameFactor, 3.2);
  assert.deepEqual(BODY_BY_ID.saturn.rings && [BODY_BY_ID.saturn.rings.innerKm, BODY_BY_ID.saturn.rings.outerKm], [74500, 140220]);
  assert.equal(BODY_BY_ID.venus.facts.rotationHours, -5832.5);
  assert.equal(BODY_BY_ID.earth.atmosphere.color, '#5fa8ff');
  assert.equal(BODY_BY_ID.moon.atmosphere, null);
  assert.equal(BODY_BY_ID.moon.parent, 'earth');
  assert.equal(BODY_BY_ID.enceladus.parent, 'saturn');
  assert.equal(BODY_BY_ID.io.parent, 'jupiter');
  assert.equal(BODY_BY_ID.triton.parent, 'neptune');
});
