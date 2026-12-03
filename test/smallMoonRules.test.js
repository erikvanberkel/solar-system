import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnMoons, ringsOn, ringsShow, pickableCount, dotsOpacity, nearestDot } from '../src/scene/smallMoonRules.js';

const OPEN = { scenarioRunning: false, labelsVisible: true, uiHidden: false };

test('a planet\'s small moons are drawn from the planet or any of its moons', () => {
  for (const focusId of ['saturn', 'titan', 's-2019-s-41']) assert.equal(drawnMoons({ focusId, scenarioRunning: false }).rocks, 'saturn');
  for (const focusId of ['sun', 'venus', 'cassini']) assert.equal(drawnMoons({ focusId, scenarioRunning: false }).rocks, null);
  assert.equal(ringsOn(OPEN), true);
});
test('with the Labels switch off the rocks stay drawn; only the rings go', () => {
  assert.equal(drawnMoons({ focusId: 'saturn', scenarioRunning: false }).rocks, 'saturn');
  assert.equal(ringsOn({ ...OPEN, labelsVisible: false }), false);
});
test('with the interface hidden (H) it is as with the Labels switch off', () => {
  assert.equal(drawnMoons({ focusId: 'janus', scenarioRunning: false }).rocks, 'saturn');
  assert.equal(ringsOn({ ...OPEN, uiHidden: true }), false);
});
test('a running scenario hides both the rings and the rocks', () => {
  assert.deepEqual(drawnMoons({ focusId: 'saturn', scenarioRunning: true }), { rocks: null, always: null });
  assert.equal(ringsOn({ ...OPEN, scenarioRunning: true }), false);
});
test('the small moon in focus is always drawn', () => {
  assert.deepEqual(drawnMoons({ focusId: 's-2019-s-41', scenarioRunning: true }), { rocks: null, always: 's-2019-s-41' });
  assert.deepEqual(drawnMoons({ focusId: 's-2019-s-41', scenarioRunning: false }), { rocks: 'saturn', always: 's-2019-s-41' });
  assert.deepEqual(drawnMoons({ focusId: 'saturn', scenarioRunning: false }), { rocks: 'saturn', always: null });
});
test('while rings show every drawn moon can be pointed at; otherwise only the one in focus', () => {
  assert.equal(pickableCount({ drawn: 285, ringStrength: 1, always: null }), 285);
  assert.equal(pickableCount({ drawn: 285, ringStrength: 0, always: null }), 0); // Labels off at Saturn
  assert.equal(pickableCount({ drawn: 285, ringStrength: 0, always: 'telesto' }), 1); // Labels off at Telesto
  assert.equal(pickableCount({ drawn: 1, ringStrength: 0, always: 's-2019-s-41' }), 1); // a scenario running
});
test('the dots fade out as the view pulls far back', () => {
  assert.equal(dotsOpacity({ cameraDistanceKm: 2e6, systemShownKm: 6.6e5 }), 1);
  assert.equal(dotsOpacity({ cameraDistanceKm: 7e6, systemShownKm: 6.6e5 }), 0);
  assert.equal(ringsShow(1), true);
  assert.equal(ringsShow(0), false);
});
test('pulled far back with a small moon in focus, it stays drawn and can be pointed at', () => {
  const ringStrength = dotsOpacity({ cameraDistanceKm: 1e9, systemShownKm: 6.6e5 });
  assert.equal(ringsShow(ringStrength), false);
  const { always } = drawnMoons({ focusId: 'telesto', scenarioRunning: false });
  assert.equal(always, 'telesto');
  assert.equal(pickableCount({ drawn: 285, ringStrength, always }), 1);
});
test('pointing picks the nearest dot within reach, or a big rock anywhere on it', () => {
  const dots = [{ id: 'a', x: 100, y: 100, radiusPx: 1 }, { id: 'b', x: 110, y: 100, radiusPx: 1 }, { id: 'c', x: 300, y: 300, radiusPx: 40 }];
  assert.equal(nearestDot({ x: 104, y: 100, dots }), 'a');
  assert.equal(nearestDot({ x: 200, y: 200, dots }), null);
  assert.equal(nearestDot({ x: 330, y: 300, dots }), 'c');
});
