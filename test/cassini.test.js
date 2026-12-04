import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCassini, paceSpeed, milestones, nextStop, SATURN_RADIUS_KM } from '../src/astro/cassini.js';
import { milestoneSlow, currentMilestone } from '../src/astro/flight.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { mapHeliocentric, mapMoon } from '../src/scale.js';
import { jdFromDate } from '../src/astro/time.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/cassini.json', import.meta.url), 'utf8'));
const cassini = createCassini(data);
const { events } = data;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const MINUTE = 1 / 1440;
const RS = SATURN_RADIUS_KM;
const MOONS = ['titan', 'enceladus'];
const distanceTo = (id, jd) => len(sub(cassini.positionKm(jd), heliocentricPositions(jd)[id]));
/** Where a body is shown at scale t: planets plainly, Saturn's moons in its system's scale. */
function shownBody(id, jd, t) {
  const planets = heliocentricPositions(jd);
  return MOONS.includes(id) ? mapMoon('saturn', planets.saturn, sub(planets[id], planets.saturn), t) : mapHeliocentric(planets[id], t);
}
const shownDistanceTo = (id, jd, t) => len(sub(cassini.displayKm(jd, t), shownBody(id, jd, t)));
const above = (id, km) => km - BODY_BY_ID[id].equatorialRadiusKm;

test('the four gravity assists pass the app\'s planets at the real distances', () => {
  // NASA: 284 km above Venus on 26 April 1998, 623 km on 24 June 1999,
  // 1,171 km above Earth on 18 August 1999, 9.7 million km from Jupiter on 30 December 2000.
  const [v1, v2] = events.venus;
  const cases = [['venus', v1, 284, utc(1998, 3, 26, 13, 45)], ['venus', v2, 623, utc(1999, 5, 24, 20, 30)], ['earth', events.earth, 1171, utc(1999, 7, 18, 3, 28)]];
  for (const [id, f, km, when] of cases) {
    assert.ok(Math.abs(f.jd - when) < 30 * MINUTE, `${id} flyby at JD ${f.jd}`);
    assert.ok(Math.abs(above(id, distanceTo(id, f.jd)) - km) < 0.05 * km, `${id}: ${above(id, distanceTo(id, f.jd))} km up, NASA ${km}`);
  }
  assert.ok(Math.abs(events.jupiter.jd - utc(2000, 11, 30, 10, 5)) < 0.5, 'Jupiter on 30 December 2000');
  assert.ok(Math.abs(distanceTo('jupiter', events.jupiter.jd) - 9.7e6) < 0.1e6, `${distanceTo('jupiter', events.jupiter.jd)} km`);
});

test('it arrives at Saturn on 1 July 2004, inside the ring plane\'s gap, and orbits it for thirteen years', () => {
  assert.ok(Math.abs(events.arrival.jd - utc(2004, 6, 1, 3, 30)) < 0.1, `closest at JD ${events.arrival.jd}`);
  // NASA: about 20,000 km above the cloud tops.
  assert.ok(Math.abs(above('saturn', events.arrival.distanceKm) - 20000) < 1500, `${above('saturn', events.arrival.distanceKm)} km up`);
  // NASA counts 294 orbits; the data has a pass closest to Saturn for each, and for the arrival.
  assert.ok(Math.abs(events.periapses.length - 294) <= 2, `${events.periapses.length} passes`);
  for (let jd = events.arrival.jd; jd < cassini.endJd; jd += 3.7) {
    const d = distanceTo('saturn', jd);
    assert.ok(d > RS && d < 2e7, `${d} km from Saturn at JD ${jd}`);
  }
});

test('127 close Titan flybys, the last on 22 April 2017 at 979 km', () => {
  assert.equal(events.titan.length, 127);
  const last = events.titan[events.titan.length - 1];
  assert.ok(Math.abs(last.jd - utc(2017, 3, 22, 6, 8)) < 30 * MINUTE, `last at JD ${last.jd}`);
  assert.ok(Math.abs(above('titan', distanceTo('titan', last.jd)) - 979) < 10, `${above('titan', distanceTo('titan', last.jd))} km up`);
  // Lowest of all: T70 on 21 June 2009, 880 km.
  const lowest = Math.min(...events.titan.map((f) => f.distanceKm));
  assert.ok(Math.abs(above('titan', lowest) - 880) < 10, `${above('titan', lowest)} km`);
});

test('23 close Enceladus flybys, the deepest dive through its plume on 28 October 2015 at 49 km', () => {
  // NASA counts 23 targeted flybys; the data has every pass within 10,000 km.
  assert.ok(Math.abs(events.enceladus.length - 23) <= 1, `${events.enceladus.length} flybys`);
  const plume = milestones(events).find((m) => m.id === 'plume');
  assert.ok(Math.abs(plume.jd - utc(2015, 9, 28, 15, 22)) < 30 * MINUTE, `at JD ${plume.jd}`);
  // Over the south pole, 248 km from the centre.
  assert.ok(Math.abs(distanceTo('enceladus', plume.jd) - 248.3 - 49) < 6, `${distanceTo('enceladus', plume.jd)} km from the centre`);
});

test('the Grand Finale: 22 dives between the rings and the planet, then into Saturn', () => {
  const dives = events.periapses.filter((p) => p.jd > utc(2017, 3, 23));
  assert.equal(dives.length, 22);
  for (const p of dives) {
    // Inside the D ring's inner edge (about 66,000 km), above the clouds.
    assert.ok(p.distanceKm > RS + 1000 && p.distanceKm < 66000, `${p.distanceKm} km from the centre`);
  }
  assert.ok(Math.abs(dives[0].jd - utc(2017, 3, 26, 9, 0)) < 0.1, 'the first on 26 April 2017');
  // The end: loss of signal at 10:32 UTC on 15 September 2017, already in the atmosphere.
  assert.ok(Math.abs(cassini.endJd - utc(2017, 8, 15, 10, 32)) < 2 * MINUTE);
  assert.ok(above('saturn', distanceTo('saturn', cassini.endJd)) < 2000, 'deep in the upper atmosphere');
  assert.ok(events.endSpeedKmS > 30 && events.endSpeedKmS < 36, `${events.endSpeedKmS} km/s`);
});

test('the path has no jumps where a track round a planet or moon starts or ends', () => {
  // Each of the 158 tracks is blended in and out smoothly only if it reaches beyond its blend.
  const eps = 1e-6; // days
  const gap = (jd) => len(sub(cassini.positionKm(jd + eps), cassini.positionKm(jd - eps)));
  for (const [name, rows] of Object.entries(data.tracks)) {
    if (name === 'sun') continue;
    const ends = [rows[0], rows[rows.length - 7]]
      .filter((jd) => jd > cassini.launchJd && jd < cassini.endJd); // the track leaving Earth covers the launch pad; the flight ends in Saturn
    for (const jd of ends) {
      const motion = len(sub(cassini.positionKm(jd + 3 * eps), cassini.positionKm(jd + eps)));
      assert.ok(gap(jd) < motion + 1, `${name} at JD ${jd}: ${gap(jd) - motion} km jump`);
    }
  }
});

test('at true scale the display position is the true position', () => {
  for (const jd of [cassini.launchJd + 0.1, events.earth.jd, events.arrival.jd, events.titan[50].jd, events.enceladus[5].jd]) {
    assert.deepEqual(cassini.displayKm(jd, 1), cassini.positionKm(jd));
  }
});

test('the shown path never enters a planet or moon, in any scale', () => {
  const checks = [...cassini.times];
  for (const f of [...events.titan, ...events.enceladus, ...events.periapses]) for (let k = -12; k <= 12; k++) checks.push(f.jd + k * 2 * MINUTE);
  for (const t of [0, 0.4, 1]) {
    for (const jd of checks) {
      if (jd > cassini.endJd - 0.02) continue; // the end is inside Saturn
      for (const id of ['earth', 'venus', 'jupiter', 'saturn', ...MOONS]) {
        const radius = BODY_BY_ID[id].polarRadiusKm;
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > radius, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
    }
  }
});

test('in the viewable scale a close moon flyby is shown at its real distance', () => {
  for (const moon of MOONS) {
    for (const f of events[moon].filter((f) => f.distanceKm < 2e4)) {
      const shown = shownDistanceTo(moon, f.jd, 0);
      const real = distanceTo(moon, f.jd);
      assert.ok(Math.abs(shown - real) < 0.02 * real, `${moon} at JD ${f.jd}: shown ${shown} km, really ${real}`);
    }
  }
});

test('in the viewable scale the dives between the rings and the planet are where they were', () => {
  for (const p of events.periapses.slice(-22)) {
    const shown = shownDistanceTo('saturn', p.jd, 0);
    assert.ok(Math.abs(shown - distanceTo('saturn', p.jd)) < 1, `${shown} vs ${distanceTo('saturn', p.jd)} km`);
    assert.ok(Math.abs(shown - p.distanceKm) < 20, `${shown} vs JPL's ${p.distanceKm} km`);
  }
});

test('the next stop is each planet in turn, then Saturn, then the moon flybys', () => {
  const stop = (jd) => nextStop(events, jd);
  assert.equal(stop(cassini.launchJd).body, 'venus');
  assert.equal(stop(events.venus[0].jd + 2).body, 'venus');
  assert.equal(stop(events.venus[1].jd + 2).body, 'earth');
  assert.equal(stop(events.earth.jd + 2).body, 'jupiter');
  assert.deepEqual(stop(events.jupiter.jd + 2), { body: 'saturn', jd: events.arrival.jd });
  assert.equal(stop(events.arrival.jd + 1).body, 'titan');
  const plume = milestones(events).find((m) => m.id === 'plume');
  assert.deepEqual(stop(plume.jd - 0.2), { body: 'enceladus', jd: plume.jd });
  assert.equal(stop(cassini.endJd - 1), null);
});

test('Auto pace: an orbit of Saturn takes about a second, and the whole flight under half an hour', () => {
  const list = milestones(events);
  const speedAt = (jd) => paceSpeed({
    nearest: cassini.nearest(jd),
    orbiting: cassini.orbit.reached(jd),
    angularRate: cassini.orbit.angularRate(jd),
    moonFlybyDays: cassini.moonFlybyDays(jd),
    slowTo: milestoneSlow(list, jd),
  });
  const realSeconds = (from, to) => {
    let s = 0;
    for (let jd = from; jd < to; s += 1 / 30) jd += speedAt(jd) / 30 / 86400;
    return s;
  };
  const p = events.periapses;
  for (const k of [20, 150, 250, 280]) {
    const s = realSeconds(p[k].jd + 0.5, p[k + 1].jd + 0.5);
    assert.ok(s > 0.5 && s < 6, `orbit ${k}: ${s} s on screen`); // orbit 20 has two Titan flybys
  }
  // A Titan flyby is slowed enough to be seen.
  const titan = events.titan[60];
  assert.ok(realSeconds(titan.jd - 0.05, titan.jd + 0.05) > 0.5);
  const total = realSeconds(cassini.launchJd, cassini.endJd);
  assert.ok(total > 10 * 60 && total < 25 * 60, `${total / 60} minutes in all`);
});

test('milestones are in flight order, and Auto pace slows down at each', () => {
  const list = milestones(events);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'venus1', 'venus2', 'earth', 'jupiter', 'arrival', 'huygens', 'smile', 'plume', 'finale', 'end']);
  // 26 April 2017, the first of the dives.
  assert.ok(Math.abs(list.find((m) => m.id === 'finale').jd - utc(2017, 3, 26, 9, 0)) < 0.1);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} is after ${list[i - 1].id}`);
  for (const m of list) {
    assert.ok(m.jumpJd <= m.jd && m.jd - m.jumpJd < 30, `${m.id} jumps to ${m.jd - m.jumpJd} days before`);
    assert.ok(milestoneSlow(list, m.jd) <= 86400, `${m.id} is slowed for`);
  }
  // Away from them the cap eases off: a day away, at least a day a second.
  assert.ok(milestoneSlow(list, utc(2010, 0, 1)) > 86400 * 30);
  assert.ok(milestoneSlow(list, list[7].jd - 1) >= 86400);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(cassini.launchJd - 1), null);
  assert.equal(current(utc(2006, 0, 1)), 'huygens');
  assert.equal(current(cassini.endJd + 1), 'end');
});
