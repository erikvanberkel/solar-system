import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createJuno, nextStop, milestones, paceSpeed, milestoneSlow, currentMilestone, MOONS,
} from '../src/astro/juno.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { jdFromDate } from '../src/astro/time.js';
import { mapHeliocentric, mapMoon } from '../src/scale.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { dot, len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/juno.json', import.meta.url), 'utf8'));
const juno = createJuno(data);
const { events } = data;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const MINUTE = 1 / 1440;
const distanceTo = (id, jd) => len(sub(juno.positionKm(jd), heliocentricPositions(jd)[id]));
const above = (id, km) => km - BODY_BY_ID[id].equatorialRadiusKm;
/** Where a body is shown at scale t: planets plainly, Jupiter's moons in its system's scale. */
function shownBody(id, jd, t) {
  const planets = heliocentricPositions(jd);
  return MOONS.includes(id) ? mapMoon('jupiter', planets.jupiter, sub(planets[id], planets.jupiter), t) : mapHeliocentric(planets[id], t);
}
const shownDistanceTo = (id, jd, t) => len(sub(juno.displayKm(jd, t), shownBody(id, jd, t)));

test('the Earth flyby passes the app\'s Earth at the real time and height', () => {
  // NASA: 559 km above the ocean off South Africa, 19:21 UTC on 9 October 2013.
  assert.ok(Math.abs(events.earth.jd - utc(2013, 9, 9, 19, 21)) < 5 * MINUTE, `closest at JD ${events.earth.jd}`);
  // Measured from the equatorial radius it would be 5 km lower: at 34° south the
  // flattened Earth is narrower.
  const up = juno.aboveKm('earth', events.earth.jd);
  assert.ok(Math.abs(up - 559) < 0.01 * 559, `${up} km up`);
});

test('it arrives at Jupiter on 5 July 2016 and every close pass skims the clouds', () => {
  // NASA: orbit insertion in the early hours of 5 July 2016 UTC, within 5,000 km of the cloud tops.
  assert.ok(Math.abs(events.arrival.jd - utc(2016, 6, 5, 3, 0)) < 1 / 24, `closest at JD ${events.arrival.jd}`);
  const arrivalUp = juno.aboveKm('jupiter', events.arrival.jd);
  assert.ok(arrivalUp > 3000 && arrivalUp < 5000, `${arrivalUp} km above the clouds at arrival`);
  // Later passes come over high northern latitudes, where the flattened planet is
  // 4,600 km narrower: measured from its equatorial radius some would be underground.
  // Until mid-2025 the passes were 3,400 to 8,000 km up; since then they
  // climb with each orbit (to nearly 19,000 km by 2028 in JPL's plan).
  for (const p of events.perijoves) {
    const up = juno.aboveKm('jupiter', p.jd);
    if (p.jd < utc(2025, 6, 1)) assert.ok(up > 3000 && up < 8000, `${up} km above the clouds at JD ${p.jd}`);
    else assert.ok(up > 3000 && up < 20000, `${up} km above the clouds at JD ${p.jd}`);
  }
});

test('the moon flybys pass the app\'s moons at the real heights', () => {
  // NASA: Ganymede 1,038 km up on 7 June 2021, Europa 352 km on 29 September 2022,
  // Io about 1,500 km on 30 December 2023 and again on 3 February 2024. NASA gives
  // some times as received on Earth, half an hour or more after the event.
  const cases = [
    ['ganymede', 0, 1038, 0.02, utc(2021, 5, 7, 16, 57)],
    ['europa', 0, 352, 0.03, utc(2022, 8, 29, 9, 36)],
    ['io', 0, 1500, 0.05, utc(2023, 11, 30, 8, 36)],
    ['io', 1, 1500, 0.05, utc(2024, 1, 3, 17, 48)],
  ];
  for (const [moon, k, km, tol, when] of cases) {
    const f = events[moon][k];
    assert.ok(Math.abs(f.jd - when) < 1 / 24, `${moon} ${k + 1} at JD ${f.jd}`);
    const up = above(moon, distanceTo(moon, f.jd));
    assert.ok(Math.abs(up - km) < tol * km, `${moon} ${k + 1}: ${up} km up, NASA ${km}`);
  }
  assert.equal(events.callisto.length, 0, 'no close pass of Callisto');
});

test('the path has no jumps where a track round a planet or moon starts or ends', () => {
  // Each track is blended in and out smoothly only if it reaches beyond its blend.
  const eps = 1e-6; // days
  const gap = (jd) => len(sub(juno.positionKm(jd + eps), juno.positionKm(jd - eps)));
  for (const [name, rows] of Object.entries(data.tracks)) {
    if (name === 'sun') continue;
    const ends = [rows[0], rows[rows.length - 7]]
      .filter((jd) => jd > juno.launchJd && jd < juno.endJd); // the track leaving Earth covers the launch pad
    for (const jd of ends) {
      const motion = len(sub(juno.positionKm(jd + 3 * eps), juno.positionKm(jd + eps)));
      assert.ok(gap(jd) < motion + 1, `${name} at JD ${jd}: ${gap(jd) - motion} km jump`);
    }
  }
});

test('at true scale the display position is the true position', () => {
  for (const jd of [juno.launchJd + 0.1, events.earth.jd, events.arrival.jd, events.europa[0].jd, events.perijoves[80].jd]) {
    assert.deepEqual(juno.displayKm(jd, 1), juno.positionKm(jd));
  }
});

test('the shown path never enters a planet or moon, in any scale', () => {
  const checks = [...juno.times];
  for (const f of [...MOONS.flatMap((m) => events[m]), ...events.perijoves]) for (let k = -12; k <= 12; k++) checks.push(f.jd + k * 2 * MINUTE);
  for (const t of [0, 0.4, 1]) {
    for (const jd of checks) {
      for (const id of ['earth', ...MOONS]) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > BODY_BY_ID[id].polarRadiusKm, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
      // Jupiter is drawn flattened along its pole.
      const rel = sub(juno.displayKm(jd, t), shownBody('jupiter', jd, t));
      const z = dot(rel, bodyOrientation('jupiter', jd).pole);
      const inside = (dot(rel, rel) - z * z) / BODY_BY_ID.jupiter.equatorialRadiusKm ** 2 + (z * z) / BODY_BY_ID.jupiter.polarRadiusKm ** 2;
      assert.ok(inside > 1, `inside Jupiter at JD ${jd}, t=${t}`);
    }
  }
});

test('in the viewable scale a close moon flyby is shown at its real distance', () => {
  for (const moon of MOONS) {
    for (const f of events[moon]) {
      const shown = shownDistanceTo(moon, f.jd, 0);
      const real = distanceTo(moon, f.jd);
      assert.ok(Math.abs(shown - real) < 0.02 * real, `${moon} at JD ${f.jd}: shown ${shown} km, really ${real}`);
    }
  }
});

test('the next stop is Earth, then Jupiter, then each close pass or moon flyby in turn', () => {
  const stop = (jd) => nextStop(events, jd);
  const pj = events.perijoves;
  assert.deepEqual(stop(juno.launchJd), { body: 'earth', jd: events.earth.jd });
  assert.deepEqual(stop(events.earth.jd + 1), { body: 'jupiter', jd: events.arrival.jd });
  assert.deepEqual(stop(events.arrival.jd + 1), { body: 'jupiter', jd: pj[1].jd });
  const ganymede = events.ganymede[0].jd;
  assert.deepEqual(stop(ganymede - 0.2), { body: 'ganymede', jd: ganymede });
  assert.deepEqual(stop(ganymede + 0.2), { body: 'jupiter', jd: pj[34].jd });
  assert.deepEqual(stop(events.io[1].jd - 1), { body: 'io', jd: events.io[1].jd });
  assert.equal(stop(juno.endJd), null);
});

test('milestones are in flight order, end today, and Auto pace slows down at each', () => {
  const today = utc(2026, 11, 4);
  const list = milestones(juno, today);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'earth', 'arrival', 'ganymede', 'europa', 'io1', 'io2', 'today']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} is after ${list[i - 1].id}`);
  for (const m of list) {
    assert.ok(m.jumpJd <= m.jd && m.jd - m.jumpJd < 30, `${m.id} jumps to ${m.jd - m.jumpJd} days before`);
    if (m.id !== 'today') assert.ok(milestoneSlow(list, m.jd) <= 3600, `${m.id} is slowed for`);
  }
  assert.equal(list.at(-1).jd, today);
  // Past the end of JPL's plan, today is where the path ends.
  assert.equal(milestones(juno, utc(2030, 0, 1)).at(-1).jd, juno.endJd);
  // Away from them the cap eases off: a day away, at least a day a second.
  assert.ok(milestoneSlow(list, list[3].jd - 1) >= 86400);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(juno.launchJd - 1), null);
  assert.equal(current(utc(2022, 0, 1)), 'ganymede');
  assert.equal(current(today + 1), 'today');
});

test('Auto pace: an orbit of Jupiter takes a second or two, and launch to today about six minutes', () => {
  const list = milestones(juno, utc(2026, 11, 4));
  const speedAt = (jd) => paceSpeed({
    nearest: juno.nearest(jd),
    aroundJupiter: juno.aroundJupiter(jd),
    angularRate: juno.angularRateAroundJupiter(jd),
    moonFlybyDays: juno.moonFlybyDays(jd),
    slowTo: milestoneSlow(list, jd),
  });
  const realSeconds = (from, to) => {
    let s = 0;
    for (let jd = from; jd < to; s += 1 / 30) jd += speedAt(jd) / 30 / 86400;
    return s;
  };
  const p = events.perijoves;
  for (const k of [5, 40, 70, 88]) {
    const s = realSeconds(p[k].jd + 0.5, p[k + 1].jd + 0.5);
    assert.ok(s > 0.8 && s < 2.2, `orbit ${k}: ${s} s on screen`);
  }
  // A moon flyby is slowed enough to be seen.
  const europa = events.europa[0];
  assert.ok(realSeconds(europa.jd - 0.02, europa.jd + 0.02) > 1);
  const total = realSeconds(juno.launchJd, list.at(-1).jd);
  assert.ok(total > 5 * 60 && total < 8 * 60, `${total / 60} minutes in all`);
});

test('the orbits are counted as NASA numbers the close passes', () => {
  // NASA numbers each pass closest to Jupiter after arrival: Ganymede was passed on
  // the way into the 34th, Europa into the 45th, Io into the 57th and 58th.
  const cases = [['ganymede', 0, 34], ['europa', 0, 45], ['io', 0, 57], ['io', 1, 58]];
  for (const [moon, k, pj] of cases) {
    const flyby = events[moon][k].jd;
    const next = events.perijoves.find((p) => p.jd > flyby);
    assert.ok(next.jd - flyby < 1, `${moon} the day before a pass`);
    assert.equal(juno.orbits(flyby), pj - 1, `${moon}: orbits before`);
    assert.equal(juno.orbits(next.jd + 1e-4), pj, `${moon}: orbits after`);
  }
  assert.equal(juno.orbits(events.arrival.jd - 1), 0);
  assert.equal(juno.orbits(events.arrival.jd + 30), 0);
});
