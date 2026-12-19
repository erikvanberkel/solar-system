import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScenarioManager } from '../src/scenarios/manager.js';

function fake(id, log, { fail = false } = {}) {
  return {
    id,
    async start() {
      log.push(`start ${id}`);
      if (fail) throw new Error('no data');
    },
    stop: () => log.push(`stop ${id}`),
    update: (frame) => log.push(`update ${id} ${frame.jd}`),
  };
}

test('toggling a scenario starts it, toggling again stops it', async () => {
  const log = [];
  const m = createScenarioManager([fake('a', log)]);
  assert.equal(m.active, null);
  await m.toggle('a');
  assert.equal(m.active.id, 'a');
  await m.toggle('a');
  assert.equal(m.active, null);
  assert.deepEqual(log, ['start a', 'stop a']);
});

test('starting a second scenario stops the first', async () => {
  const log = [];
  const m = createScenarioManager([fake('a', log), fake('b', log)]);
  await m.toggle('a');
  await m.toggle('b');
  assert.equal(m.active.id, 'b');
  assert.deepEqual(log, ['start a', 'stop a', 'start b']);
});

test('only the running scenario gets frame updates', async () => {
  const log = [];
  const m = createScenarioManager([fake('a', log), fake('b', log)]);
  m.update({ jd: 1 });
  await m.toggle('b');
  m.update({ jd: 2 });
  assert.deepEqual(log, ['start b', 'update b 2']);
});

test('a scenario that fails to start is not running and reports why', async () => {
  const log = [];
  const m = createScenarioManager([fake('a', log, { fail: true })]);
  await m.toggle('a');
  assert.equal(m.active, null);
  assert.equal(m.errorFor('a').message, 'no data');
  m.update({ jd: 1 });
  assert.deepEqual(log, ['start a']);
});

test('a scenario is not updated or restarted while it is still starting', async () => {
  const log = [];
  let release;
  const slow = {
    id: 'slow',
    start: () => new Promise((resolve) => { log.push('start'); release = resolve; }),
    stop: () => log.push('stop'),
    update: () => log.push('update'),
  };
  const m = createScenarioManager([slow]);
  const starting = m.toggle('slow');
  m.toggle('slow');
  m.update({ jd: 1 });
  assert.equal(m.active, null);
  release();
  await starting;
  assert.equal(m.active.id, 'slow');
  assert.deepEqual(log, ['start']);
});

test('listeners hear about every change of the running scenario', async () => {
  const seen = [];
  const m = createScenarioManager([fake('a', [])]);
  m.onChange(() => seen.push(m.active?.id ?? null));
  await m.toggle('a');
  await m.toggle('a');
  assert.deepEqual(seen, ['a', null]);
});

test('the manager hands steerClock to the running scenario only', async () => {
  const log = [];
  const steering = { ...fake('a', log), steerClock: (clock) => log.push(`steer a ${clock.jd}`) };
  const m = createScenarioManager([steering, fake('b', log)]);
  m.steerClock({ jd: 1 }); // none running
  await m.toggle('b');
  m.steerClock({ jd: 2 }); // one that does not steer
  await m.toggle('a');
  m.steerClock({ jd: 3 });
  assert.deepEqual(log.filter((x) => x.startsWith('steer')), ['steer a 3']);
});
