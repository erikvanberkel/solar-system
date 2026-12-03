import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BODIES, BODY_BY_ID } from '../src/data/bodies.js';
import { PLANET_IDS } from '../src/astro/ephemeris.js';

test('bodies are the Sun, the planets, Pluto and their moons in UI order', () => {
  assert.deepEqual(BODIES.map((b) => b.id), ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'io', 'saturn', 'enceladus', 'titan', 'uranus', 'neptune', 'triton', 'pluto', 'charon']);
  for (const id of ['sun', 'moon', 'io', 'enceladus', 'titan', 'triton', 'pluto', 'charon', ...PLANET_IDS]) assert.equal(BODY_BY_ID[id].id, id);
  for (const id of ['enceladus', 'titan']) assert.equal(BODY_BY_ID[id].parent, 'saturn');
  assert.equal(BODY_BY_ID.pluto.parent, 'sun');
  assert.equal(BODY_BY_ID.charon.parent, 'pluto');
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
