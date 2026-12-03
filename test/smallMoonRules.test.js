import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dotsPlanet, dotsOpacity, drawnMoons, nearestDot } from '../src/scene/smallMoonRules.js';

test('a planet\'s dots show from the planet or any of its moons', () => {
  const on = { scenarioRunning: false, labelsVisible: true };
  for (const focusId of ['saturn', 'titan', 's-2019-s-41']) assert.equal(dotsPlanet({ focusId, ...on }), 'saturn');
  for (const focusId of ['sun', 'venus', 'cassini']) assert.equal(dotsPlanet({ focusId, ...on }), null);
});
test('a running scenario or the Labels switch hides the dots', () => {
  assert.equal(dotsPlanet({ focusId: 'saturn', scenarioRunning: true, labelsVisible: true }), null);
  assert.equal(dotsPlanet({ focusId: 'saturn', scenarioRunning: false, labelsVisible: false }), null);
});
test('a small moon in focus stays drawn when the dots are hidden', () => {
  assert.deepEqual(drawnMoons({ focusId: 's-2019-s-41', dotsPlanetId: null }), { rocks: null, always: 's-2019-s-41' });
  assert.deepEqual(drawnMoons({ focusId: 'saturn', dotsPlanetId: 'saturn' }), { rocks: 'saturn', always: null });
});
test('the dots fade out as the view pulls far back', () => {
  assert.equal(dotsOpacity({ cameraDistanceKm: 2e6, systemShownKm: 6.6e5 }), 1);
  assert.equal(dotsOpacity({ cameraDistanceKm: 7e6, systemShownKm: 6.6e5 }), 0);
});
test('pointing picks the nearest dot within reach, or a big rock anywhere on it', () => {
  const dots = [{ id: 'a', x: 100, y: 100, radiusPx: 1 }, { id: 'b', x: 110, y: 100, radiusPx: 1 }, { id: 'c', x: 300, y: 300, radiusPx: 40 }];
  assert.equal(nearestDot({ x: 104, y: 100, dots }), 'a');
  assert.equal(nearestDot({ x: 200, y: 200, dots }), null);
  assert.equal(nearestDot({ x: 330, y: 300, dots }), 'c');
});
