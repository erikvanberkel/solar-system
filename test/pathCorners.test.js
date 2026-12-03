import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnDeg, piecesFor } from '../src/scene/pathCorners.js';

test('a straight path does not turn, a right angle turns 90 degrees', () => {
  assert.equal(turnDeg([0, 0, 0], [1, 0, 0], [5, 0, 0]), 0);
  assert.ok(Math.abs(turnDeg([0, 0, 0], [1, 0, 0], [1, 3, 0]) - 90) < 1e-9);
  assert.ok(Math.abs(turnDeg([0, 0, 0], [1, 0, 0], [0, 0, 0]) - 180) < 1e-9);
  assert.ok(Math.abs(turnDeg([0, 0, 0], [2, 0, 0], [3, 0, 1]) - 45) < 1e-9);
});

test('a path that stands still has no turn', () => {
  assert.equal(turnDeg([1, 2, 3], [1, 2, 3], [4, 5, 6]), 0);
  assert.equal(turnDeg([1, 2, 3], [4, 5, 6], [4, 5, 6]), 0);
  assert.equal(turnDeg([NaN, 0, 0], [1, 0, 0], [2, 0, 0]), 0);
});

test('a gentle stretch is one piece; a sharp one gets more, up to a limit', () => {
  assert.equal(piecesFor(0, 0), 1);
  assert.equal(piecesFor(4, 3), 1);
  assert.equal(piecesFor(1, 9), 3);
  assert.equal(piecesFor(20, 2), 5);
  assert.equal(piecesFor(180, 180), 12);
  assert.equal(piecesFor(NaN, NaN), 1);
});
