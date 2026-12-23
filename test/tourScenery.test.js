import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScenery } from '../src/tour/scenery.js';
import { allOrNone } from '../src/allOrNone.js';
import { createGroundUsers } from '../src/scene/groundUsers.js';

/** A world that keeps only what is in it, as strict as the real one about what it is asked to take away. */
function createWorld() {
  const held = new Map();
  return {
    held,
    addObject(object) { held.set(object.id, object); },
    removeObject(id) { assert.ok(held.delete(id), `${id} is not in the world`); },
  };
}

/** Scenery whose loads end when told to: `arrive(i)` or `fail(i)`. */
function setup(world = createWorld(), id = 'pad') {
  const loads = [], freed = [];
  const scenery = createScenery({
    world,
    load: () => new Promise((resolve, reject) => {
      const n = loads.length;
      loads.push({
        arrive: () => resolve({ n, objects: [{ id }], release: () => freed.push(n) }),
        fail: () => reject(new Error('offline')),
      });
    }),
  });
  return { world, scenery, loads, freed };
}

test('scenery is in the world while the tour plays, and freed after; the next play loads it anew', async () => {
  const { world, scenery, loads, freed } = setup();
  for (const n of [0, 1]) {
    const ready = scenery.prepare();
    loads[n].arrive();
    await ready;
    assert.equal(scenery.now.n, n);
    assert.ok(world.held.has('pad'));
    scenery.drop();
    assert.deepEqual([scenery.now, world.held.size, freed.at(-1)], [null, 0, n]);
  }
  scenery.drop();
  assert.deepEqual(freed, [0, 1], 'nothing is freed twice');
});

test('closed while it loads, what arrives late is freed and never gets into the world', async () => {
  const { world, scenery, loads, freed } = setup();
  const ready = scenery.prepare();
  scenery.drop();
  loads[0].arrive();
  await ready;
  assert.deepEqual([scenery.now, world.held.size, freed], [null, 0, [0]]);
});

test('closed and played again while it loads, it is loaded once and kept', async () => {
  const { world, scenery, loads, freed } = setup();
  const first = scenery.prepare();
  scenery.drop();
  const second = scenery.prepare();
  assert.equal(loads.length, 1);
  loads[0].arrive();
  await Promise.all([first, second]);
  assert.deepEqual([scenery.now.n, world.held.size, freed], [0, 1, []]);
});

test('a load that fails can be tried again', async () => {
  const { scenery, loads } = setup();
  const ready = scenery.prepare();
  loads[0].fail();
  await assert.rejects(ready, /offline/);
  scenery.drop();
  const again = scenery.prepare();
  loads[1].arrive();
  await again;
  assert.equal(scenery.now.n, 1);
});

test('of things loaded together, all are given or none is kept', async () => {
  const freed = [];
  const thing = (name) => ({ name, release: () => freed.push(name) });
  assert.deepEqual((await allOrNone([Promise.resolve(thing('a')), 2])).map((x) => x.name ?? x), ['a', 2]);
  assert.deepEqual(freed, []);
  let late;
  const failing = allOrNone([Promise.resolve(thing('a')), Promise.reject(new Error('offline')), new Promise((r) => { late = r; }), {}]);
  late(thing('b'));
  await assert.rejects(failing, /offline/);
  assert.deepEqual(freed, ['a', 'b']);
});

test('a picture of the ground stays until the last of its users is done with it', async () => {
  const released = [];
  const users = createGroundUsers({ load: async (path) => { if (path === 'gone') throw new Error('offline'); return path; }, release: (path) => released.push(path) });
  await Promise.all([users.load('cape'), users.load('cape')]);
  users.release('cape');
  assert.deepEqual(released, []);
  users.release('cape');
  assert.deepEqual(released, ['cape']);
  await users.load('cape');
  await assert.rejects(users.load('gone'), /offline/);
  users.release('cape');
  assert.deepEqual(released, ['cape', 'gone', 'cape'], 'one that did not load has no user left');
});
