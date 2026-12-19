import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextureSwitcher } from '../src/scene/textureSwitcher.js';

function fixture({ maxSize = 8192, ultra = false, loadOne } = {}) {
  const applied = [], released = [], loaded = [];
  const store = {
    maxSize, ultra,
    loadOne: async (path) => { loaded.push(path); return loadOne ? loadOne(path) : path; },
    get: (path) => path,
    release: (path) => released.push(path),
    upload: async () => {},
  };
  const set = { lo: '2k/low', hi: '8k/high', medium: '8k/4k_mid', ultra: '16k/16k_high' };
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
