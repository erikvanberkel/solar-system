import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextureSwitcher } from '../src/scene/textureSwitcher.js';
import { createQueue } from '../src/scene/queue.js';

const SET = { lo: '2k/low', hi: '8k/high', medium: '8k/4k_mid', ultra: '16k/16k_high' };

function fixture({ maxSize = 8192, ultra = false, shrinks = false, set = SET, loadOne } = {}) {
  const applied = [], released = [], loaded = [];
  const store = {
    maxSize, ultra, shrinks,
    loadOne: async (path) => { loaded.push(path); return loadOne ? loadOne(path) : path; },
    get: (path) => path,
    release: (path) => released.push(path),
    upload: async () => {},
  };
  const switchSet = createTextureSwitcher(store, [{ set, apply: (value) => applied.push(value) }]);
  return { switchSet, applied, released, loaded };
}

test('selects the supported resolution and restores the low map', async () => {
  const f = fixture({ maxSize: 4096, ultra: true });
  await f.switchSet('hi');
  await f.switchSet('lo');
  assert.deepEqual(f.applied, ['8k/4k_mid', '2k/low']);
  assert.deepEqual(f.released, ['8k/4k_mid']);
});

test('a change during loading releases the map without applying it', async () => {
  let finish;
  const f = fixture({ loadOne: () => new Promise((resolve) => { finish = resolve; }) });
  const high = f.switchSet('hi');
  const low = f.switchSet('lo');
  finish('high');
  await Promise.all([high, low]);
  assert.deepEqual(f.applied, []);
  assert.deepEqual(f.released, ['8k/high']);
});

test('failed loads can be retried', async () => {
  let fail = true;
  const f = fixture({ loadOne: async (path) => { if (fail) throw Error('load failed'); return path; } });
  await assert.rejects(f.switchSet('hi'), /load failed/);
  fail = false;
  await f.switchSet('hi');
  assert.deepEqual(f.applied, ['8k/high']);
});

test('where the start maps were shrunk, a body without a larger map it can use gets its own at full size', async () => {
  const f = fixture({ maxSize: 4096, shrinks: true, set: { lo: '2k/low', hi: '8k/8k_high' } });
  await f.switchSet('hi');
  await f.switchSet('lo');
  assert.deepEqual(f.applied, ['2k/low#full', '2k/low']);
  assert.deepEqual(f.released, ['2k/low#full']);
});

test('where they were not, there is nothing to switch', async () => {
  const f = fixture({ set: { lo: '2k/low' } });
  await f.switchSet('hi');
  assert.deepEqual(f.loaded, []);
});

test('a queue runs no more jobs at once than it may, and goes on after a failure', async () => {
  const queue = createQueue(2);
  let running = 0, most = 0;
  const job = (i) => async () => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 1));
    running--;
    if (i === 1) throw Error('bad');
    return i;
  };
  const results = await Promise.allSettled([0, 1, 2, 3, 4].map((i) => queue(job(i))));
  assert.equal(most, 2);
  assert.deepEqual(results.map((r) => r.value ?? r.reason.message), [0, 'bad', 2, 3, 4]);
});
