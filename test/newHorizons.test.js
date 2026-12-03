import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewHorizons, milestones, paceSpeed, nextStop } from '../src/astro/newHorizons.js';
import { heliocentricPositions, AU_KM } from '../src/astro/ephemeris.js';
import { mapHeliocentric, mapMoon } from '../src/scale.js';
import { moonOffsetKm } from '../src/astro/moons.js';
import { jdFromDate } from '../src/astro/time.js';
import { len, sub, angleDeg } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/new-horizons.json', import.meta.url), 'utf8'));
const nh = createNewHorizons(data);
const { events } = data;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const MINUTE = 1 / 1440;
const PLUTO_RADIUS_KM = 1188.3;

/** Closest approach to one of the app's bodies, minute by minute through a window. */
function closest(body, from, to) {
  let best = { km: Infinity };
  for (let jd = from; jd < to; jd += MINUTE / 4) {
    const planets = heliocentricPositions(jd);
    const km = len(sub(nh.positionKm(jd, planets), planets[body]));
    if (km < best.km) best = { km, jd };
  }
  return best;
}

test('New Horizons leaves from the app\'s Earth, past the Moon\'s orbit within nine hours', () => {
  const planets = heliocentricPositions(nh.launchJd);
  const start = len(sub(nh.positionKm(nh.launchJd, planets), planets.earth));
  assert.ok(Math.abs(start - len(data.tracks.earth.slice(1, 4))) < 1, 'anchored to Earth at launch');
  const fromEarth = (jd) => len(sub(nh.positionKm(jd), heliocentricPositions(jd).earth));
  // Lift-off was at 19:00 UTC on 19 January 2006.
  assert.ok(fromEarth(utc(2006, 0, 20, 4)) > 384400, `nine hours on: ${fromEarth(utc(2006, 0, 20, 4))} km`);
});

test('it passes the app\'s Jupiter 2.3 million km out on 28 February 2007', () => {
  const best = closest('jupiter', utc(2007, 1, 28), utc(2007, 2, 1));
  assert.ok(Math.abs(best.km - 2.3e6) < 0.01 * 2.3e6, `${best.km} km`);
  assert.ok(Math.abs(best.jd - utc(2007, 1, 28, 5, 44)) < 10 * MINUTE, `JD ${best.jd}`);
});

test('it passes the app\'s Pluto 12,500 km above the ground at 11:48 UTC on 14 July 2015', () => {
  const best = closest('pluto', utc(2015, 6, 14, 11), utc(2015, 6, 14, 13));
  assert.ok(Math.abs(best.km - PLUTO_RADIUS_KM - 12500) < 50, `${best.km - PLUTO_RADIUS_KM} km up`);
  assert.ok(Math.abs(best.jd - utc(2015, 6, 14, 11, 48)) < 2 * MINUTE, `JD ${best.jd}`);
});

test('and the app\'s Charon 29,400 km out 14 minutes later', () => {
  const best = closest('charon', utc(2015, 6, 14, 11, 30), utc(2015, 6, 14, 12, 40));
  assert.ok(Math.abs(best.km - 29430) < 100, `${best.km} km`);
  assert.ok(Math.abs(best.jd - utc(2015, 6, 14, 12, 2)) < 2 * MINUTE, `JD ${best.jd}`);
});

test('in the app\'s sky Pluto hides the Sun from it for 11 minutes from 12:44 UTC', () => {
  const sunBehindPluto = (jd) => {
    const planets = heliocentricPositions(jd);
    const p = nh.positionKm(jd, planets);
    const toPluto = sub(planets.pluto, p);
    return angleDeg(toPluto, p.map((x) => -x)) < (Math.asin(PLUTO_RADIUS_KM / len(toPluto)) * 180) / Math.PI;
  };
  const start = utc(2015, 6, 14, 12, 44, 20), end = utc(2015, 6, 14, 12, 55, 20);
  assert.ok(sunBehindPluto((start + end) / 2), 'hidden in the middle');
  assert.ok(!sunBehindPluto(start - MINUTE) && !sunBehindPluto(end + MINUTE), 'in sight a minute either side');
  assert.ok(Math.abs(events.sunHidden.start - start) < MINUTE && Math.abs(events.sunHidden.end - end) < MINUTE, 'JPL agrees');
});

test('in the viewable scale the flyby is shown at its true distances from Pluto and Charon', () => {
  for (const jd of [events.pluto.jd, events.charon.jd, events.sunHidden.start]) {
    const planets = heliocentricPositions(jd);
    const shown = nh.displayKm(jd, 0, planets);
    const p = nh.positionKm(jd, planets);
    const pluto = mapHeliocentric(planets.pluto, 0);
    const charon = mapMoon('pluto', planets.pluto, moonOffsetKm('charon', jd), 0);
    const check = (name, shownKm, trueKm) => assert.ok(Math.abs(shownKm - trueKm) < 0.005 * trueKm, `${name}: ${shownKm} km shown, ${trueKm} km true`);
    check('Pluto', len(sub(shown, pluto)), len(sub(p, planets.pluto)));
    check('Charon', len(sub(shown, charon)), len(sub(p, planets.charon)));
  }
});

test('at true scale the display position is the true position', () => {
  for (const jd of [nh.launchJd + 0.1, events.jupiter.jd, events.pluto.jd, events.arrokoth.jd, utc(2026, 0, 1)]) {
    assert.deepEqual(nh.displayKm(jd, 1), nh.positionKm(jd));
  }
});

test('the path has no jumps where the body-anchored and Sun-centred tracks blend', () => {
  const step = 10 * MINUTE;
  for (const [from, to] of [[nh.launchJd, nh.launchJd + 30], [events.jupiter.jd - 75, events.jupiter.jd + 75], [events.pluto.jd - 75, events.pluto.jd + 50]]) {
    let prev = nh.positionKm(from);
    for (let jd = from + step; jd < to; jd += step) {
      const p = nh.positionKm(jd);
      const kmS = len(sub(p, prev)) / 600;
      const want = nh.speedKmS(jd - step / 2);
      assert.ok(Math.abs(kmS - want) < 2.5, `step speed ${kmS} vs ${want} km/s at JD ${jd}`);
      prev = p;
    }
  }
});

test('on to Arrokoth, 43 times as far from the Sun as Earth, and on through the Kuiper Belt', () => {
  const au = (jd) => len(nh.positionKm(jd)) / AU_KM;
  assert.ok(Math.abs(au(events.arrokoth.jd) - 43.3) < 0.3, `Arrokoth: ${au(events.arrokoth.jd)} AU`);
  assert.ok(Math.abs(events.arrokoth.distanceKm - 3537) < 20, `${events.arrokoth.distanceKm} km`);
  assert.ok(Math.abs(events.arrokoth.jd - utc(2019, 0, 1, 5, 33)) < 2 * MINUTE, `JD ${events.arrokoth.jd}`);
  assert.ok(au(utc(2026, 11, 1)) > 60, `December 2026: ${au(utc(2026, 11, 1))} AU`);
});

test('the steps run in order from launch to today, a flyby\'s starting before its closest approach', () => {
  const now = utc(2026, 11, 3);
  const list = milestones(events, now);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'jupiter', 'heart', 'pluto', 'charon', 'behind', 'arrokoth', 'today']);
  for (let k = 1; k < list.length; k++) assert.ok(list[k].jd > list[k - 1].jd, `${list[k].id} after ${list[k - 1].id}`);
  for (const m of list) assert.ok(m.jumpJd <= m.jd && m.jd - m.jumpJd < 2, m.id);
  assert.equal(list.at(-1).jd, now);
  const text = Object.fromEntries(list.map((m) => [m.id, m.text]));
  assert.match(text.pluto, /12,500 km/);
  assert.match(text.charon, /28,800 km above Charon/); // NASA's figure, from the surface
  assert.match(text.behind, /12:44 UTC.*the Sun.*12:45.*Earth.*11 minutes/);
  assert.match(text.arrokoth, /3,500 km/);
});

test('the next stop is Jupiter, then Pluto, which stays in view to look back on', () => {
  assert.equal(nextStop(events, nh.launchJd + 1).body, 'jupiter');
  assert.equal(nextStop(events, events.jupiter.jd + 30).body, 'pluto');
  assert.equal(nextStop(events, events.pluto.jd - 1).jd, events.pluto.jd);
  assert.equal(nextStop(events, utc(2026, 0, 1)).body, 'pluto');
});

test('auto pace plays the Pluto flyby, from the heart picture to the Sun going behind, in one to two minutes', () => {
  const list = milestones(events, utc(2026, 11, 3));
  const from = list.find((m) => m.id === 'heart').jumpJd;
  let seconds = 0;
  for (let jd = from; jd < events.sunHidden.start; seconds += 0.1) {
    const planets = heliocentricPositions(jd);
    const p = nh.positionKm(jd, planets);
    jd += (paceSpeed({ nearestKm: nh.nearest(jd, planets).distanceKm, sunDistanceKm: len(p) }) * 0.1) / 86400;
  }
  assert.ok(seconds > 60 && seconds < 120, `${seconds.toFixed(0)} s`);
});

test('auto pace crosses the eight years from Jupiter to Pluto in under two minutes', () => {
  let seconds = 0;
  for (let jd = events.jupiter.jd + 30; jd < events.pluto.jd - 60; seconds += 0.1) {
    const planets = heliocentricPositions(jd);
    jd += (paceSpeed({ nearestKm: nh.nearest(jd, planets).distanceKm, sunDistanceKm: len(nh.positionKm(jd, planets)) }) * 0.1) / 86400;
  }
  assert.ok(seconds < 120, `${seconds.toFixed(0)} s`);
});
