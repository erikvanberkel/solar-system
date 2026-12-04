import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMessenger, nextStop, milestones, paceSpeed } from '../src/astro/messenger.js';
import { milestoneSlow, currentMilestone } from '../src/astro/flight.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { jdFromUTC as utc } from '../src/astro/time.js';
import { mapHeliocentric } from '../src/scale.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/messenger.json', import.meta.url), 'utf8'));
const messenger = createMessenger(data);
const { events } = data;
const MINUTE = 1 / 1440;
const distanceTo = (id, jd) => len(sub(messenger.positionKm(jd), heliocentricPositions(jd)[id]));
const shownDistanceTo = (id, jd, t) => len(sub(messenger.displayKm(jd, t), mapHeliocentric(heliocentricPositions(jd)[id], t)));

test('the flybys pass the app\'s planets at the real times and heights', () => {
  // NASA: Earth 2,347 km over central Mongolia at 19:13 UTC on 2 August 2005;
  // Venus 2,987 km on 24 October 2006 and 338 km on 5 June 2007; Mercury 201 km
  // on 14 January 2008, 199 km on 6 October 2008 and 228 km on 29 September 2009
  // (201.4, 199.4 and 227.6 km: NASA measures from Mercury's mean radius, and so does the app).
  const cases = [
    ['earth', events.earth, 2347, utc(2005, 7, 2, 19, 13)],
    ['venus', events.venus[0], 2987, utc(2006, 9, 24, 8, 34)],
    ['venus', events.venus[1], 338, utc(2007, 5, 5, 23, 8)],
    ['mercury', events.mercury[0], 201, utc(2008, 0, 14, 19, 5)],
    ['mercury', events.mercury[1], 199, utc(2008, 9, 6, 8, 40)],
    ['mercury', events.mercury[2], 228, utc(2009, 8, 29, 21, 55)],
  ];
  for (const [body, flyby, km, when] of cases) {
    assert.ok(Math.abs(flyby.jd - when) < 3 * MINUTE, `${body} at JD ${flyby.jd}`);
    // Measured from Earth's equatorial radius the first would be 11 km lower: at 46° north the flattened Earth is narrower.
    const up = messenger.aboveKm(body, flyby.jd);
    assert.ok(Math.abs(up - km) < (body === 'mercury' ? 0.6 : 2.5), `${body}: ${up} km up, NASA ${km}`);
  }
});

test('it goes into orbit on 18 March 2011: twelve hours a turn, from 207 km above the surface to 15,260 km', () => {
  // NASA: the engine burn began at 00:45 UTC on 18 March 2011 and ran for 15 minutes,
  // leaving an orbit of 12.07 hours from 206.8 km above the surface to 15,261 km.
  assert.ok(Math.abs(events.arrival.jd - utc(2011, 2, 18, 0, 52)) < 8 * MINUTE, `closest at JD ${events.arrival.jd}`);
  assert.equal(messenger.arrivalJd, events.arrival.jd);
  const [, first, second] = messenger.passes;
  assert.ok(Math.abs((second.jd - first.jd) * 24 - 12.07) < 0.01, `${(second.jd - first.jd) * 24} hours a turn`);
  const low = messenger.aboveKm('mercury', first.jd);
  assert.ok(Math.abs(low - 206.8) < 0.5, `${low} km up at its lowest`);
  const high = messenger.aboveKm('mercury', (first.jd + second.jd) / 2);
  assert.ok(Math.abs(high - 15261) < 15, `${high} km up at its highest`);
});

test('between its samples the path follows the orbit: every pass closest to Mercury is where JPL has it', () => {
  // The data keeps a sample or two an orbit; the passes were timed on JPL's path every five minutes.
  for (const p of messenger.passes) {
    const d = distanceTo('mercury', p.jd);
    assert.ok(Math.abs(d - p.distanceKm) < 2, `JD ${p.jd}: ${d} km from the centre, JPL ${p.distanceKm}`);
    assert.ok(distanceTo('mercury', p.jd - 2 * MINUTE) > d && distanceTo('mercury', p.jd + 2 * MINUTE) > d, `JD ${p.jd} is the closest`);
  }
});

test('4,105 orbits: eight hours a turn from April 2012, down to 25 km in 2014', () => {
  // NASA: 4,105 orbits in all; two burns on 16 and 20 April 2012 cut the orbit from
  // 11.6 hours to 8; by 12 September 2014 the closest passes had sunk to 24 km.
  assert.equal(messenger.orbits(events.arrival.jd - 1), 0);
  assert.equal(messenger.orbits(events.arrival.jd + 1), 2);
  assert.equal(messenger.orbits(messenger.endJd), 4105);
  const hours = (from) => {
    const i = messenger.passes.findIndex((p) => p.jd > from);
    return (messenger.passes[i + 1].jd - messenger.passes[i].jd) * 24;
  };
  assert.ok(Math.abs(hours(utc(2012, 3, 10)) - 11.6) < 0.05, `${hours(utc(2012, 3, 10))} hours a turn before`);
  assert.ok(Math.abs(hours(utc(2012, 3, 25)) - 8) < 0.05, `${hours(utc(2012, 3, 25))} hours a turn after`);
  const in2014 = messenger.passes.filter((p) => p.jd > utc(2014, 0, 1) && p.jd < utc(2015, 0, 1));
  const lowest = Math.min(...in2014.map((p) => messenger.aboveKm('mercury', p.jd)));
  assert.ok(lowest > 24 && lowest < 25, `${lowest} km up at its lowest in 2014`);
});

test('it ends on Mercury\'s surface on 30 April 2015, at 3.91 km/s', () => {
  // NASA: it struck at 19:26 UTC on 30 April 2015, at 3.91 km/s.
  assert.ok(Math.abs(messenger.endJd - utc(2015, 3, 30, 19, 26)) < 2 * MINUTE, `ends at JD ${messenger.endJd}`);
  const speed = messenger.orbit.speedKmS(messenger.endJd);
  assert.ok(Math.abs(speed - 3.91) < 0.01, `${speed} km/s`);
  const up = messenger.aboveKm('mercury', messenger.endJd);
  assert.ok(Math.abs(up) < 0.1, `${up} km above the surface at the end`);
});

test('the path has no jumps where a track round a planet starts or ends', () => {
  // Each track is blended in and out smoothly only if it reaches beyond its blend.
  const eps = 1e-6; // days
  const gap = (jd) => len(sub(messenger.positionKm(jd + eps), messenger.positionKm(jd - eps)));
  for (const [name, rows] of Object.entries(data.tracks)) {
    if (name === 'sun') continue;
    const ends = [rows[0], rows[rows.length - 7]]
      .filter((jd) => jd > messenger.launchJd && jd < messenger.endJd); // the track leaving Earth covers the launch pad
    for (const jd of ends) {
      const motion = len(sub(messenger.positionKm(jd + 3 * eps), messenger.positionKm(jd + eps)));
      assert.ok(gap(jd) < motion + 1, `${name} at JD ${jd}: ${gap(jd) - motion} km jump`);
    }
  }
});

test('at true scale the display position is the true position', () => {
  for (const jd of [messenger.launchJd + 0.1, events.venus[1].jd, events.mercury[0].jd, events.arrival.jd, messenger.passes[2000].jd]) {
    assert.deepEqual(messenger.displayKm(jd, 1), messenger.positionKm(jd));
  }
});

test('in the viewable scale the Mercury flybys and the orbit are shown as they were', () => {
  // Mercury's surroundings are true out past the orbit's far end (see systemDistanceKm).
  const far = (k) => (messenger.passes[k].jd + messenger.passes[k + 1].jd) / 2;
  const times = [...events.mercury.map((f) => f.jd), ...[1, 700, 2000, 3600, 4100].flatMap((k) => [messenger.passes[k].jd, far(k)])];
  for (const jd of times) {
    const shown = shownDistanceTo('mercury', jd, 0), real = distanceTo('mercury', jd);
    assert.ok(Math.abs(shown - real) < 1, `JD ${jd}: shown ${shown} km from the centre, really ${real}`);
  }
});

test('the shown path never enters a planet, in any scale', () => {
  // Every point the path is drawn through on the way there, and every pass closest to Mercury.
  const checks = [...messenger.times.filter((jd) => jd < events.arrival.jd), ...messenger.passes.map((p) => p.jd)];
  for (const f of [events.earth, ...events.venus, ...events.mercury]) for (let k = -12; k <= 12; k++) checks.push(f.jd + k * 2 * MINUTE);
  for (const t of [0, 0.4, 1]) {
    for (const jd of checks) {
      for (const id of ['earth', 'venus']) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > BODY_BY_ID[id].polarRadiusKm, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
      // Its last passes ran a km or two below Mercury's mean radius, over low plains (see createMessenger).
      const d = shownDistanceTo('mercury', jd, t);
      assert.ok(d > BODY_BY_ID.mercury.radiusKm - 2, `inside Mercury at JD ${jd}, t=${t}: ${d} km`);
    }
  }
});

test('the next stop is each planet in turn, then Mercury, then each pass closest to it', () => {
  const stop = (jd) => nextStop(events, jd);
  const [venus1, venus2] = events.venus;
  const [mercury1, mercury2, mercury3] = events.mercury;
  assert.deepEqual(stop(messenger.launchJd), { body: 'earth', jd: events.earth.jd });
  assert.deepEqual(stop(events.earth.jd + 1), { body: 'venus', jd: venus1.jd });
  assert.deepEqual(stop(venus1.jd + 1), { body: 'venus', jd: venus2.jd });
  assert.deepEqual(stop(venus2.jd + 1), { body: 'mercury', jd: mercury1.jd });
  assert.deepEqual(stop(mercury1.jd + 1), { body: 'mercury', jd: mercury2.jd });
  assert.deepEqual(stop(mercury2.jd + 1), { body: 'mercury', jd: mercury3.jd });
  assert.deepEqual(stop(mercury3.jd + 1), { body: 'mercury', jd: events.arrival.jd });
  // A stop just passed stays the next one for a few minutes.
  assert.deepEqual(stop(events.arrival.jd + 5 * MINUTE), { body: 'mercury', jd: events.arrival.jd });
  assert.deepEqual(stop(events.arrival.jd + 0.1), { body: 'mercury', jd: messenger.passes[1].jd });
  assert.deepEqual(stop(messenger.passes[3000].jd - 0.1), { body: 'mercury', jd: messenger.passes[3000].jd });
  // After the last pass there is only the ground.
  assert.equal(stop(messenger.endJd - 0.1), null);
});

test('milestones are in flight order, and Auto pace slows down at each', () => {
  const list = milestones(messenger);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'earth', 'venus1', 'venus2', 'mercury1', 'mercury2', 'mercury3', 'arrival', 'eight', 'low', 'end']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} is after ${list[i - 1].id}`);
  for (const m of list) {
    assert.ok(m.jumpJd <= m.jd && m.jd - m.jumpJd < 1, `${m.id} jumps to ${m.jd - m.jumpJd} days before`);
    assert.ok(milestoneSlow(list, m.jd) <= 900, `${m.id} is slowed for`);
    assert.ok(m.text.length > 100 && !/undefined|NaN/.test(m.text), `${m.id}: ${m.text}`);
  }
  const at = (id) => list.find((m) => m.id === id);
  // NASA: the second burn that cut the orbit to eight hours was on 20 April 2012;
  // the closest passes sank to 24 km before a burn on 12 September 2014 raised them.
  assert.ok(Math.abs(at('eight').jd - utc(2012, 3, 20, 12)) < 1, `eight hours from JD ${at('eight').jd}`);
  assert.ok(at('low').jd > utc(2014, 8, 1) && at('low').jd < utc(2014, 8, 13), `lowest of 2014 at JD ${at('low').jd}`);
  assert.equal(at('end').jd, messenger.endJd);
  // Away from them the cap eases off: a day away, at least a day a second.
  assert.ok(milestoneSlow(list, utc(2010, 6, 1)) > 86400 * 30);
  assert.ok(milestoneSlow(list, at('low').jd - 1) >= 86400);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(messenger.launchJd - 1), null);
  assert.equal(current(utc(2010, 0, 1)), 'mercury3');
  assert.equal(current(utc(2013, 0, 1)), 'eight');
  assert.equal(current(messenger.endJd + 1), 'end');
});

test('Auto pace: an orbit of Mercury takes over half a second, and the whole flight under an hour', () => {
  const list = milestones(messenger);
  const speedAt = (jd) => paceSpeed({
    nearest: messenger.nearest(jd),
    orbiting: messenger.orbit.reached(jd),
    angularRate: messenger.orbit.angularRate(jd),
    moonFlybyDays: messenger.moonFlybyDays(jd),
    slowTo: milestoneSlow(list, jd),
  });
  const frames = (from, to, fps) => {
    let n = 0;
    for (let jd = from; jd < to; n++) jd += speedAt(jd) / fps / 86400;
    return n;
  };
  const realSeconds = (from, to) => frames(from, to, 60) / 60;
  const p = messenger.passes;
  for (const k of [20, 500, 1500, 3000, 4000]) {
    const s = realSeconds(p[k].jd + 0.1, p[k + 1].jd + 0.1);
    assert.ok(s > 0.5 && s < 0.9, `orbit ${k}: ${s} s on screen`);
    // Even at 30 frames a second the clock does not step over much of an orbit at once.
    const coarse = frames(p[k].jd + 0.1, p[k + 1].jd + 0.1, 30);
    assert.ok(coarse >= 15, `orbit ${k}: ${coarse} frames at 30 a second`);
  }
  // A flyby of Mercury is slowed enough to be seen, and so are the last minutes.
  const flyby = events.mercury[0];
  assert.ok(realSeconds(flyby.jd - 0.05, flyby.jd + 0.05) > 10);
  assert.ok(realSeconds(messenger.endJd - 10 * MINUTE, messenger.endJd) > 5);
  const cruise = realSeconds(messenger.launchJd, events.arrival.jd);
  assert.ok(cruise > 3 * 60 && cruise < 6 * 60, `${cruise / 60} minutes to Mercury`);
  const total = cruise + realSeconds(events.arrival.jd, messenger.endJd);
  assert.ok(total > 30 * 60 && total < 60 * 60, `${total / 60} minutes in all`);
});
