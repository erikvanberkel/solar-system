import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPathCarry } from '../src/scene/pathCarry.js';
import { createVoyager } from '../src/astro/voyager.js';
import { createArtemis, ORION_PATH_CARRIED } from '../src/astro/artemis.js';
import { createCassini } from '../src/astro/cassini.js';
import { createMessenger } from '../src/astro/messenger.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { eclToScene } from '../src/astro/frames.js';
import { mapHeliocentric } from '../src/scale.js';
import { len, sub, angleDeg, assertClose } from './helpers.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const voyagerData = read('voyager1');
const voyager = createVoyager(voyagerData);
const artemis = createArtemis(read('artemis1'));
const cassiniData = read('cassini');
const cassini = createCassini(cassiniData);
const messengerData = read('messenger');
const messenger = createMessenger(messengerData);
const JUPITER_CA = voyagerData.events.jupiter.jd;
const TRUE = 1, VIEWABLE = 0;

/** Where body `id` is shown at time jd and scale t, scene-frame km. */
const shownBody = (id, jd, t) => eclToScene(mapHeliocentric(heliocentricPositions(jd)[id], t));
/** Where the flight's path at time `sampleJd` is drawn when the clock is at `nowJd`, scene-frame km. */
function drawn(flight, sampleJd, nowJd, t, loops) {
  const carry = createPathCarry(flight, loops);
  carry.drawAt(nowJd, t);
  return carry.place(carry.point(sampleJd, t), [0, 0, 0]);
}
/** Where the flight was at time jd relative to body `id`, as shown at scale t, scene-frame km. */
const offsetFrom = (flight, id, jd, t) => sub(eclToScene(flight.displayKm(jd, t)), shownBody(id, jd, t));

test('a flight says which planets a point of its path goes along with', () => {
  const at = (jd) => voyager.carriedBy(jd, heliocentricPositions(jd));
  assert.deepEqual(at(voyager.launchJd), [{ body: 'earth', weight: 1, visit: 'earth' }]);
  assert.deepEqual(at(voyager.launchJd - 50), [{ body: 'earth', weight: 1, visit: 'earth' }], 'waiting on the ground');
  assert.deepEqual(at(voyager.launchJd + 100), [], 'in cruise: no planet');
  assert.deepEqual(at(JUPITER_CA), [{ body: 'jupiter', weight: 1, visit: 'jupiter' }]);
  const [leaving] = at(JUPITER_CA + 12);
  assert.equal(leaving.body, 'jupiter');
  assert.ok(leaving.weight > 0.05 && leaving.weight < 0.95, `weight ${leaving.weight}`);
});

test('each pass of a planet is a visit of its own', () => {
  const at = (jd) => cassini.carriedBy(jd, heliocentricPositions(jd));
  const [first, second] = cassiniData.events.venus;
  assert.deepEqual(at(first.jd), [{ body: 'venus', weight: 1, visit: 'venus1' }]);
  assert.deepEqual(at(second.jd), [{ body: 'venus', weight: 1, visit: 'venus2' }]);
  assert.deepEqual(at(cassiniData.events.launch), [{ body: 'earth', weight: 1, visit: 'earth' }]);
  assert.deepEqual(at(cassiniData.events.earth.jd), [{ body: 'earth', weight: 1, visit: 'earth2' }]);
});

test('during a second pass of a planet the path of the first pass stays where it was', () => {
  const [first, second] = cassiniData.events.venus;
  // Venus is somewhere else on its orbit by then.
  assert.ok(len(sub(shownBody('venus', second.jd, TRUE), shownBody('venus', first.jd, TRUE))) > 1e7);
  assertClose(drawn(cassini, first.jd, second.jd, TRUE), eclToScene(cassini.displayKm(first.jd, TRUE)), 1e-3);
  assertClose(sub(drawn(cassini, second.jd - 0.1, second.jd, TRUE), shownBody('venus', second.jd, TRUE)), offsetFrom(cassini, 'venus', second.jd - 0.1, TRUE), 1e-3);
});

test('an orbiter\'s loops around now are drawn round its planet, the way in of years before is not', () => {
  const now = 2454466.5; // 1 January 2008, three and a half years after arrival
  for (const jd of [now - 20, now - 5, now + 12]) {
    assertClose(sub(drawn(cassini, jd, now, TRUE), shownBody('saturn', now, TRUE)), offsetFrom(cassini, 'saturn', jd, TRUE), 1e-3, `JD ${jd}`);
  }
  const wayIn = cassini.arrivalJd - 32; // 17 million km out, within Saturn's neighbourhood
  assert.equal(cassini.carriedBy(wayIn, heliocentricPositions(wayIn))[0].weight, 1);
  assertClose(drawn(cassini, wayIn, now, TRUE), eclToScene(cassini.displayKm(wayIn, TRUE)), 1e-3);
  // On the way in itself, and during the first loop, it is drawn with Saturn.
  for (const then of [cassini.arrivalJd - 10, cassini.arrivalJd + 60]) {
    assertClose(sub(drawn(cassini, wayIn, then, TRUE), shownBody('saturn', then, TRUE)), offsetFrom(cassini, 'saturn', wayIn, TRUE), 1e-3);
  }
});

test('MESSENGER\'s loops are drawn round Mercury while it is there, and left alone during its flybys years before', () => {
  const now = 2456079.5; // 1 June 2012, in orbit: Mercury moves 4 million km a day, the orbit is 15,000 km across
  for (const jd of [now - 1, now - 0.3, now + 0.8]) {
    assertClose(sub(drawn(messenger, jd, now, TRUE), shownBody('mercury', now, TRUE)), offsetFrom(messenger, 'mercury', jd, TRUE), 1e-3, `JD ${jd}`);
  }
  const flyby = messengerData.events.mercury[0].jd;
  assertClose(drawn(messenger, now, flyby, TRUE), eclToScene(messenger.displayKm(now, TRUE)), 1e-3);
  assertClose(sub(drawn(messenger, flyby + 0.05, flyby, TRUE), shownBody('mercury', flyby, TRUE)), offsetFrom(messenger, 'mercury', flyby + 0.05, TRUE), 1e-3);
});

test('a few hours after launch the path flown so far starts at Earth, not where Earth was', () => {
  for (const t of [TRUE, VIEWABLE]) {
    const now = voyager.launchJd + 0.2;
    const start = sub(drawn(voyager, voyager.launchJd, now, t), shownBody('earth', now, t));
    // Earth has moved half a million km since the launch (as the viewable scale shows it, 1,700 km).
    assert.ok(len(sub(shownBody('earth', now, t), shownBody('earth', voyager.launchJd, t))) > (t === TRUE ? 2e5 : 1000));
    assertClose(start, offsetFrom(voyager, 'earth', voyager.launchJd, t), 1e-3, `scale ${t}`);
  }
});

test('the path runs through the spacecraft itself', () => {
  for (const t of [TRUE, VIEWABLE]) {
    for (const now of [voyager.launchJd + 0.2, voyager.launchJd + 3, JUPITER_CA - 20, JUPITER_CA, JUPITER_CA + 200]) {
      assertClose(drawn(voyager, now, now, t), eclToScene(voyager.displayKm(now, t)), 1e-3, `scale ${t}, JD ${now}`);
    }
  }
});

test('while the spacecraft is far from every planet the path stays fixed round the Sun', () => {
  const now = JUPITER_CA - 300;
  for (const jd of [voyager.launchJd, voyager.launchJd + 2, JUPITER_CA - 1, JUPITER_CA, JUPITER_CA + 30]) {
    assertClose(drawn(voyager, jd, now, TRUE), eclToScene(voyager.displayKm(jd, TRUE)), 1e-3, `JD ${jd}`);
  }
});

test('during a flyby the path near the planet is drawn round the planet where it is now', () => {
  for (const now of [JUPITER_CA - 1.5, JUPITER_CA, JUPITER_CA + 1]) {
    for (const jd of [JUPITER_CA - 1, JUPITER_CA, JUPITER_CA + 0.7]) {
      const fromJupiter = sub(drawn(voyager, jd, now, TRUE), shownBody('jupiter', now, TRUE));
      assertClose(fromJupiter, offsetFrom(voyager, 'jupiter', jd, TRUE), 1e-3, `JD ${jd} drawn at ${now}`);
    }
  }
  // Closest approach, drawn a day and a half ahead: 349,000 km from where Jupiter is now.
  const pass = len(sub(drawn(voyager, JUPITER_CA, JUPITER_CA - 1.5, TRUE), shownBody('jupiter', JUPITER_CA - 1.5, TRUE)));
  assert.ok(Math.abs(pass - 349000) < 1500, `${pass} km`);
});

test('the stretch drawn with a planet joins the rest of the path without a corner', () => {
  // The stretches where the path goes along with the planet only in part: either side of Jupiter, and on the way out from Earth.
  const joins = [
    [JUPITER_CA, JUPITER_CA - 60, JUPITER_CA - 3],
    [JUPITER_CA, JUPITER_CA + 3, JUPITER_CA + 60],
    [voyager.launchJd + 1, voyager.launchJd + 0.5, voyager.launchJd + 20],
  ];
  for (const [now, from, to] of joins) {
    const carry = createPathCarry(voyager);
    carry.drawAt(now, TRUE);
    const step = 0.02;
    let worst = 0;
    let a = null, b = null;
    for (let jd = from; jd <= to; jd += step) {
      const c = carry.place(carry.point(jd, TRUE), [0, 0, 0]);
      if (a) worst = Math.max(worst, angleDeg(sub(b, a), sub(c, b)));
      [a, b] = [b, c];
    }
    assert.ok(worst < 0.5, `turns ${worst}° in ${step} days`);
  }
});

// A made-up flight along a straight line, past a planet that moves: the rule on its own.
const planetAt = (jd) => [1e8, 3e6 * jd, 0];
const made = {
  times: [0, 10],
  bodyIds: ['mars'],
  positionKm: (jd) => [1e6 * jd, 0, 0],
  display: (p) => p, // drawn where it is, at any scale
  carriedBy: (jd) => (Math.abs(jd - 5) < 1 ? [{ body: 'mars', weight: 0.5, visit: 'mars' }] : []),
};
const madePlanets = (jd) => ({ mars: planetAt(jd) });
function madeDrawn(sampleJd, nowJd, loops) {
  const carry = createPathCarry(made, loops);
  carry.drawAt(nowJd, TRUE, madePlanets(nowJd));
  return carry.place(carry.point(sampleJd, TRUE, madePlanets(sampleJd)), [0, 0, 0]);
}
const moved = (sampleJd, nowJd) => eclToScene(sub(planetAt(nowJd), planetAt(sampleJd)));
const plain = (jd) => eclToScene(made.positionKm(jd));
const along = (at, by, share) => at.map((x, k) => x + share * by[k]);

test('a point goes along with a planet by its own share times the spacecraft\'s share now', () => {
  assertClose(madeDrawn(5.5, 4.5), along(plain(5.5), moved(5.5, 4.5), 0.25), 1e-6);
  assertClose(madeDrawn(5.5, 8), plain(5.5), 1e-6, 'the spacecraft has left');
  assertClose(madeDrawn(2, 5), plain(2), 1e-6, 'the point is not near the planet');
});

test('a point of another visit to the planet, or of long ago, does not go along', () => {
  const twice = { ...made, carriedBy: (jd) => [{ body: 'mars', weight: 1, visit: jd < 5 ? 'mars1' : 'mars2' }] };
  const at = (sampleJd, nowJd, flight) => {
    const carry = createPathCarry(flight);
    carry.drawAt(nowJd, TRUE, madePlanets(nowJd));
    return carry.place(carry.point(sampleJd, TRUE, madePlanets(sampleJd)), [0, 0, 0]);
  };
  assertClose(at(6, 8, twice), along(plain(6), moved(6, 8), 1), 1e-6, 'the same visit');
  assertClose(at(4, 8, twice), plain(4), 1e-6, 'the visit before');
  const stays = { ...made, carriedBy: () => [{ body: 'mars', weight: 1, visit: 'mars' }] };
  assertClose(at(0, 250, stays), along(plain(0), moved(0, 250), 1), 1e-6, 'most of a year ago');
  assertClose(at(0, 700, stays), plain(0), 1e-6, 'two years ago');
  const between = sub(at(0, 450, stays), plain(0));
  assert.ok(len(between) > 0.2 * len(moved(0, 450)) && len(between) < 0.8 * len(moved(0, 450)), 'in between, part of the way');
});

test('loops round a planet go along with it whatever the time', () => {
  const loops = { body: 'mars', weight: (jd) => (jd > 7 ? 1 : 0) };
  assertClose(madeDrawn(9, 1, loops), along(plain(9), moved(9, 1), 1), 1e-6);
  assertClose(madeDrawn(2, 9, loops), plain(2), 1e-6);
  // Both at once: a share of 1 stays 1.
  const both = { body: 'mars', weight: () => 1 };
  assertClose(madeDrawn(5.5, 4.5, both), along(plain(5.5), moved(5.5, 4.5), 1), 1e-6);
  // Half as loops, a quarter for being near: 1 - (1 - 0.5)(1 - 0.25).
  const half = { body: 'mars', weight: () => 0.5 };
  assertClose(madeDrawn(5.5, 4.5, half), along(plain(5.5), moved(5.5, 4.5), 0.625), 1e-6);
});

test('a point\'s place relative to what carries it is what its turns are measured on', () => {
  const carry = createPathCarry(made, { body: 'mars', weight: () => 1 });
  const at = carry.point(3, TRUE, madePlanets(3));
  assertClose(at.rel, sub(plain(3), eclToScene(planetAt(3))), 1e-6);
  assertClose(createPathCarry(made).point(3, TRUE, madePlanets(3)).rel, plain(3), 1e-6);
});

test('Orion\'s whole path is drawn round Earth where Earth is now', () => {
  const now = (artemis.startJd + artemis.endJd) / 2;
  for (const t of [TRUE, VIEWABLE]) {
    for (const jd of [artemis.startJd, artemis.startJd + 1, now, artemis.endJd]) {
      const fromEarth = sub(drawn(artemis, jd, now, t, ORION_PATH_CARRIED), shownBody('earth', now, t));
      assertClose(fromEarth, offsetFrom(artemis, 'earth', jd, t), 1e-3, `scale ${t}, JD ${jd}`);
    }
  }
});
