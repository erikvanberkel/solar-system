import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODY_BY_ID, moonsOf } from '../src/data/bodies.js';
import { listRows, nextOpen, toggleOpen, filterMoons, isTyping } from '../src/ui/moonList.js';

test('the list is the Sun, the planets and Pluto, with their moon counts', () => {
  const rows = listRows();
  assert.deepEqual(rows.map((r) => r.body.id), ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);
  assert.deepEqual(rows.slice(0, 5).map((r) => r.moonCount), [0, 0, 0, 1, 2]);
  assert.equal(rows[6].moonCount, BODY_BY_ID.saturn.facts.moons);
});

test('a planet\'s count is its major moons and its small ones together', () => {
  for (const { body, moonCount } of listRows().slice(3)) {
    const { major, small } = moonsOf(body.id);
    assert.equal(moonCount, major.length + small.length, body.id);
  }
});

test('flying into another system opens it; staying in one leaves the list alone', () => {
  assert.equal(nextOpen({ open: 'earth', focusSystem: 'saturn', lastFocusSystem: 'earth' }), 'saturn');
  assert.equal(nextOpen({ open: null, focusSystem: 'saturn', lastFocusSystem: 'saturn' }), null); // closed by hand, stays closed
  assert.equal(nextOpen({ open: 'saturn', focusSystem: null, lastFocusSystem: 'saturn' }), 'saturn'); // off to the Sun
  assert.equal(toggleOpen('saturn', 'saturn'), null);
  assert.equal(toggleOpen('saturn', 'jupiter'), 'jupiter');
});

test('flying within a system brings its planet back when another was opened by hand', () => {
  // At Saturn, Jupiter opened with its arrow, then a key flies to Titan.
  assert.equal(nextOpen({ open: 'jupiter', focusSystem: 'saturn', lastFocusSystem: 'saturn' }), 'saturn');
  assert.equal(nextOpen({ open: 'saturn', focusSystem: 'saturn', lastFocusSystem: 'saturn' }), 'saturn');
  assert.equal(nextOpen({ open: null, focusSystem: null, lastFocusSystem: null }), null);
});

test('the filter finds a moon however its name is typed', () => {
  const small = moonsOf('saturn').small;
  for (const text of ['S/2019 S 41', 's2019s41', 's 2019 s 41', 'S/2019 (S) 41']) {
    assert.ok(filterMoons(small, text).some((m) => m.name === 'S/2019 S 41'), text);
  }
  assert.deepEqual(filterMoons(small, 'PHOE').map((m) => m.id), ['phoebe']);
  assert.equal(filterMoons(small, '').length, small.length);
  assert.deepEqual(filterMoons(small, 'zzzz'), []);
  assert.doesNotThrow(() => filterMoons(small, '[(*\\'));
});

test('odd filter text never throws, and text with no letters or digits keeps all', () => {
  const small = moonsOf('jupiter').small;
  for (const text of ['/', '   ', '[', ')', '\\', '.*', '?', '$^', '−']) {
    assert.equal(filterMoons(small, text).length, small.length, JSON.stringify(text));
  }
  assert.deepEqual(filterMoons(small, ' hima LIA ').map((m) => m.name), ['Himalia']);
});

test('typing in a field is not a shortcut', () => {
  assert.ok(isTyping({ target: { tagName: 'INPUT' } }));
  assert.ok(!isTyping({ target: { tagName: 'BUTTON' } }));
  assert.ok(!isTyping({ target: null }));
});

test('a text area and a drop-down count as typing too', () => {
  assert.ok(isTyping({ target: { tagName: 'TEXTAREA' } }));
  assert.ok(isTyping({ target: { tagName: 'SELECT' } }));
  assert.ok(!isTyping({ target: { tagName: 'BODY' } }));
  assert.ok(!isTyping({}));
});
