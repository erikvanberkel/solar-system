import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimeline } from '../src/tour/timeline.js';
import { add, directionAt, lensFor, lookingAt, lookPutting, overShoulder, placeInPicture, scaled, withTurn } from '../src/tour/pose.js';
import { dot, len, sub, unit } from '../src/astro/vec3.js';
import { assertClose } from './helpers.js';

const near = (a, b, tol) => assertClose([a], [b], tol); // the helper compares lists

const shots = [
  { id: 'a', seconds: 10, captions: [{ at: 0, text: 'one' }, { at: 6, text: 'two' }] },
  { id: 'b', seconds: 5, captions: [{ at: 1, text: 'three' }], cutIn: false },
  { id: 'c', seconds: 5, captions: [] },
];

test('a moment of the tour has its shot, its place in it and its caption', () => {
  const line = createTimeline(shots);
  assert.equal(line.total, 20);
  assert.deepEqual([line.at(3).shot.id, line.at(3).local, line.at(3).u, line.at(3).caption], ['a', 3, 0.3, 'one']);
  assert.equal(line.at(6).caption, 'two');
  assert.deepEqual([line.at(10).shot.id, line.at(10).caption], ['b', '']);
  assert.equal(line.at(99).shot.id, 'c');
  assert.equal(line.at(-1).shot.id, 'a');
});

test('the picture dips to black at a cut, and not where a shot runs on', () => {
  const line = createTimeline(shots);
  assert.equal(line.at(0).black, 1);
  assert.equal(line.at(5).black, 0);
  assert.equal(line.at(10).black, 0);
  assert.equal(line.at(15).black, 1);
  assert.ok(line.at(14.8).black > 0 && line.at(14.8).black < 1);
  assert.equal(line.at(20).black, 1);
});

test('the arrow keys go to the next shot, back to this one, or to the one before', () => {
  const line = createTimeline(shots);
  assert.equal(line.step(3, 1), 10);
  assert.equal(line.step(18, 1), null);
  assert.equal(line.step(8, -1), 0);
  assert.equal(line.step(14, -1), 10);
  assert.equal(line.step(10.5, -1), 0);
  assert.equal(line.step(1, -1), 0);
});

const view = { up: [0, 1, 0], fov: 40, aspect: 1.78 };

test('a direction can be put anywhere in the picture', () => {
  const dir = unit([0.3, 0.2, -1]);
  for (const place of [[0, 0], [0.8, 0.4], [-1.2, -0.7]]) {
    const look = lookPutting(dir, place, view);
    directionAt(place, { look, ...view }).forEach((c, k) => near(c, dir[k], 1e-6));
  }
});

test('over the shoulder: the craft and the planet are each where they were asked for, the craft at its distance', () => {
  const toFar = unit([1, 0.1, 0.4]);
  const pose = overShoulder({ focus: 'x', toFar, farAt: [-0.6, 0.2], nearAt: [0.7, -0.3], distance: 30, ...view });
  near(len(pose.at), 30, 1e-9);
  const far = placeInPicture(scaled(toFar, 1e9), pose, view.aspect), craft = placeInPicture([0, 0, 0], pose, view.aspect);
  near(far.x, -0.6 / 1.78, 1e-3);
  near(far.y, 0.2, 1e-3);
  near(craft.x, 0.7 / 1.78, 1e-3);
  near(craft.y, -0.3, 1e-3);
  assert.ok(far.ahead && craft.ahead);
});

test('an upright phone gets a wider lens, and what is at the side of the picture stays in it', () => {
  assert.equal(lensFor(40, 1.78), 40);
  assert.ok(lensFor(40, 0.46) > 60);
  const pose = overShoulder({ focus: 'x', toFar: [1, 0, 0], farAt: [-1, 0], nearAt: [1, 0], distance: 30, up: [0, 1, 0], fov: 40, aspect: 0.46 });
  for (const p of [[1e9, 0, 0], [0, 0, 0]]) assert.ok(Math.abs(placeInPicture(p, pose, 0.46).x) < 0.95);
});

test('the viewer can turn round what the shot is about, and it stays where it was in the picture', () => {
  const pose = lookingAt({ focus: 'x', at: [0, 20, 100], target: [5, 0, 0], place: [0.4, 0.1], ...view });
  assert.equal(withTurn(pose, { yaw: 0, pitch: 0, zoom: 1 }), pose);
  const before = placeInPicture(pose.pivot, pose, 1.78);
  const after = withTurn(pose, { yaw: 1, pitch: 0.2, zoom: 1 });
  near(len(sub(after.at, pose.pivot)), len(sub(pose.at, pose.pivot)), 1e-9);
  const seen = placeInPicture(pose.pivot, after, 1.78);
  near(seen.x, before.x, 1e-6);
  near(seen.y, before.y, 1e-6);
  near(len(sub(withTurn(pose, { yaw: 0, pitch: 0, zoom: 2 }).at, pose.pivot)), 2 * len(sub(pose.at, pose.pivot)), 1e-9);
});

test('a turn never tips the view over the top', () => {
  const pose = lookingAt({ focus: 'x', at: [0, 0, 100], ...view });
  for (const pitch of [9, -9]) assert.ok(Math.abs(dot(withTurn(pose, { yaw: 0, pitch, zoom: 1 }).look, [0, 1, 0])) < 1);
  assert.deepEqual(add([1, 2, 3], [1, 1, 1], 2), [3, 4, 5]);
});
