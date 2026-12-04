import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createVoyager, paceSpeed, milestones, nextStop } from '../src/astro/voyager.js';
import { currentMilestone } from '../src/astro/flight.js';
import { heliocentricPositions, AU_KM } from '../src/astro/ephemeris.js';
import { mapHeliocentric, mapNearPlanets } from '../src/scale.js';
import { jdFromDate } from '../src/astro/time.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { len, sub, angleDeg } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/voyager1.json', import.meta.url), 'utf8'));
const voyager = createVoyager(data);
const JUPITER_CA = data.events.jupiter.jd;
const SATURN_CA = data.events.saturn.jd;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const distanceTo = (id, jd) => len(sub(voyager.positionKm(jd), heliocentricPositions(jd)[id]));
const shownDistanceTo = (id, jd, t) => len(sub(voyager.displayKm(jd, t), mapHeliocentric(heliocentricPositions(jd)[id], t)));

test('Voyager passes the app\'s Jupiter at the real flyby distance', () => {
  // NASA: closest approach 5 March 1979, 349,000 km from Jupiter's centre.
  assert.ok(Math.abs(JUPITER_CA - utc(1979, 2, 5, 12, 5)) < 0.01, `closest approach at JD ${JUPITER_CA}`);
  const d = distanceTo('jupiter', JUPITER_CA);
  assert.ok(Math.abs(d - 349000) < 1500, `${d} km`);
});

test('Voyager passes the app\'s Saturn at the real flyby distance', () => {
  // NASA: closest approach 12 November 1980, 124,000 km above the cloud tops (60,268 km radius).
  assert.ok(Math.abs(SATURN_CA - utc(1980, 10, 12, 23, 46)) < 0.01, `closest approach at JD ${SATURN_CA}`);
  const d = distanceTo('saturn', SATURN_CA);
  assert.ok(Math.abs(d - 184300) < 1500, `${d} km`);
});

test('Voyager leaves from the app\'s Earth', () => {
  const first = data.tracks.earth.slice(1, 4);
  assert.ok(Math.abs(distanceTo('earth', voyager.launchJd) - len(first)) < 1, 'anchored to Earth at launch');
  assert.ok(len(first) < 60000, `starts ${len(first)} km from Earth's centre`);
  assert.ok(distanceTo('earth', voyager.launchJd + 2) > 1e6, 'two days later it is far past the Moon');
});

test('before launch the spacecraft waits at Earth', () => {
  const before = distanceTo('earth', voyager.launchJd - 300);
  assert.ok(Math.abs(before - distanceTo('earth', voyager.launchJd)) < 1, `${before} km`);
});

test('between and beyond the planets Voyager is where JPL puts it', () => {
  const au = (jd) => len(voyager.positionKm(jd)) / AU_KM;
  // The "family portrait" was taken from about 40 AU; the heliopause crossing was at about 121 AU.
  assert.ok(Math.abs(au(utc(1990, 1, 14)) - 40.5) < 0.6, `1990: ${au(utc(1990, 1, 14))} AU`);
  assert.ok(Math.abs(au(utc(2012, 7, 25)) - 121.6) < 0.6, `2012: ${au(utc(2012, 7, 25))} AU`);
});

test('after the data ends Voyager keeps coasting outward', () => {
  const au = (jd) => len(voyager.positionKm(jd)) / AU_KM;
  const perYear = au(voyager.endJd + 3652.5) - au(voyager.endJd);
  assert.ok(Math.abs(perYear / 10 - 3.56) < 0.1, `${perYear / 10} AU per year`);
});

test('the path has no jumps where the planet-anchored and Sun-centred tracks blend', () => {
  const step = 10 / 1440;
  for (const [from, to] of [[voyager.launchJd, voyager.launchJd + 30], [JUPITER_CA - 50, JUPITER_CA + 50], [SATURN_CA - 50, SATURN_CA + 50]]) {
    let prev = voyager.positionKm(from);
    for (let jd = from + step; jd < to; jd += step) {
      const p = voyager.positionKm(jd);
      const kmS = len(sub(p, prev)) / 600;
      const want = voyager.speedKmS(jd - step / 2);
      assert.ok(Math.abs(kmS - want) < 2.5, `step speed ${kmS} vs ${want} km/s at JD ${jd}`);
      prev = p;
    }
  }
});

test('speed relative to the Sun matches the mission record', () => {
  // About 17 km/s today (3.6 AU per year).
  assert.ok(Math.abs(voyager.speedKmS(utc(2026, 10, 29)) - 16.9) < 0.2, `${voyager.speedKmS(utc(2026, 10, 29))} km/s`);
});

test('at true scale the display position is the true position', () => {
  for (const jd of [voyager.launchJd + 0.1, JUPITER_CA, SATURN_CA + 3, utc(2000, 0, 1)]) {
    assert.deepEqual(voyager.displayKm(jd, 1), voyager.positionKm(jd));
  }
});

test('in the viewable scale, far from any planet, Voyager follows the compressed distances', () => {
  const jd = utc(2000, 0, 1);
  const want = mapHeliocentric(voyager.positionKm(jd), 0);
  const got = voyager.displayKm(jd, 0);
  assert.ok(len(sub(got, want)) < 1e-4 * len(want), `off by ${len(sub(got, want))} km`);
});

test('in the viewable scale a flyby is shown closer in than it was, but clear of the planet', () => {
  const jupiter = shownDistanceTo('jupiter', JUPITER_CA, 0) / BODY_BY_ID.jupiter.equatorialRadiusKm;
  assert.ok(jupiter > 1.5 && jupiter < 2.5, `Jupiter pass shown at ${jupiter} radii (really 4.9)`);
});

test('in the viewable scale the Saturn flyby stays outside the rings', () => {
  // The F ring, the outermost one drawn, ends 140,180 km from Saturn's centre.
  for (let jd = SATURN_CA - 3; jd < SATURN_CA + 3; jd += 1 / 144) {
    const d = shownDistanceTo('saturn', jd, 0);
    assert.ok(d > 145000, `${d} km from Saturn at JD ${jd}`);
  }
});

test('in the viewable scale Voyager steadily closes in on a planet, then steadily leaves', () => {
  for (const t of [0, 0.5]) {
    for (const [id, ca] of [['jupiter', JUPITER_CA], ['saturn', SATURN_CA]]) {
      let prev = shownDistanceTo(id, ca - 100, t);
      for (let jd = ca - 100 + 0.25; jd <= ca; jd += 0.25) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d < prev, `${id} t=${t}: receding ${ca - jd} days before the flyby (${prev} → ${d} km)`);
        prev = d;
      }
      for (let jd = ca + 0.25; jd <= ca + 100; jd += 0.25) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > prev, `${id} t=${t}: approaching ${jd - ca} days after the flyby (${prev} → ${d} km)`);
        prev = d;
      }
    }
  }
});

test('the shown path never enters a planet or the Sun, in any scale', () => {
  for (const t of [0, 0.3, 0.7, 1]) {
    for (const jd of voyager.times) {
      for (const id of ['earth', 'jupiter', 'saturn']) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > 1.02 * BODY_BY_ID[id].equatorialRadiusKm, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
    }
  }
});

test('the shown path moves smoothly through the flybys in the viewable scale', () => {
  // No step may be wildly longer than its neighbours.
  for (const ca of [JUPITER_CA, SATURN_CA]) {
    const steps = [];
    let prev = voyager.displayKm(ca - 20, 0);
    for (let jd = ca - 20 + 1 / 24; jd < ca + 20; jd += 1 / 24) {
      const p = voyager.displayKm(jd, 0);
      steps.push(len(sub(p, prev)));
      prev = p;
    }
    for (let i = 1; i < steps.length; i++) {
      const ratio = steps[i] / steps[i - 1];
      assert.ok(ratio < 1.5 && ratio > 1 / 1.5, `step ${i} changes by ×${ratio}`);
    }
  }
});

test('mapNearPlanets leaves a point alone when no planet is near', () => {
  const p = [3e9, 1e9, 2e8];
  const anchors = [{ posKm: [7e8, 0, 0], radiusKm: 71492, clearRadii: [1.3, 3] }];
  const want = mapHeliocentric(p, 0);
  const got = mapNearPlanets(p, 0, anchors);
  assert.ok(len(sub(got, want)) < 1e-6 * len(want));
});

test('mapNearPlanets shows a point near a planet in its true direction, outside the planet', () => {
  const planet = [7e8, 0, 0];
  const anchors = [{ posKm: planet, radiusKm: 71492, clearRadii: [1.3, 3] }];
  const got = mapNearPlanets([7e8 + 100000, 200000, 0], 0, anchors);
  const offset = sub(got, mapHeliocentric(planet, 0));
  assert.ok(angleDeg(offset, [100000, 200000, 0]) < 0.5, `direction off by ${angleDeg(offset, [100000, 200000, 0])}°`);
  assert.ok(len(offset) > 1.3 * 71492 && len(offset) < 3 * 71492, `shown ${len(offset)} km out`);
});

test('mapNearPlanets keeps even a point at the surface outside the planet', () => {
  const planet = [7e8, 0, 0];
  const anchors = [{ posKm: planet, radiusKm: 71492, clearRadii: [1.3, 3] }];
  for (const t of [0, 0.25, 0.5, 0.75]) {
    const got = mapNearPlanets([7e8, 71492, 0], t, anchors);
    const d = len(sub(got, mapHeliocentric(planet, t)));
    assert.ok(d >= 71492, `t=${t}: ${d} km from the centre`);
  }
});

test('the clock runs slowly near a planet and fast in the empty stretches', () => {
  const AU = AU_KM;
  assert.equal(paceSpeed({ nearestKm: 400000, sunDistanceKm: 5.2 * AU }), 3600); // flyby: 1 hour/s
  assert.equal(paceSpeed({ nearestKm: 5e6, sunDistanceKm: 5.2 * AU }), 21600); // days out: 6 hours/s
  assert.equal(paceSpeed({ nearestKm: 3e7, sunDistanceKm: 5.2 * AU }), 86400); // weeks out: 1 day/s
  assert.equal(paceSpeed({ nearestKm: 3e8, sunDistanceKm: 3 * AU }), 604800); // cruise: 1 week/s
  assert.equal(paceSpeed({ nearestKm: 6e9, sunDistanceKm: 40 * AU }), 31557600); // past the planets: 1 year/s
});

test('milestones are in flight order and the current one is the latest reached', () => {
  const now = utc(2026, 10, 29);
  const list = milestones(data.events, now);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'jupiter', 'saturn', 'portrait', 'interstellar', 'lightday', 'today']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} is after ${list[i - 1].id}`);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(voyager.launchJd - 1), null);
  assert.equal(current(voyager.launchJd + 100), 'launch');
  assert.equal(current(JUPITER_CA + 1), 'jupiter');
  assert.equal(current(utc(2000, 0, 1)), 'portrait');
  assert.equal(current(now + 1), 'today');
});

test('the next stop is Jupiter, then Saturn, then nothing', () => {
  const stop = (jd) => nextStop(data.events, jd);
  assert.deepEqual(stop(voyager.launchJd), { body: 'jupiter', jd: JUPITER_CA });
  assert.equal(stop(JUPITER_CA + 3).body, 'jupiter', 'held a few days after passing');
  assert.deepEqual(stop(JUPITER_CA + 10), { body: 'saturn', jd: SATURN_CA });
  assert.equal(stop(SATURN_CA + 10), null);
});

test('jumping to a flyby lands shortly before the closest approach', () => {
  const list = milestones(data.events, utc(2026, 10, 29));
  const jupiter = list.find((m) => m.id === 'jupiter');
  assert.ok(jupiter.jumpJd < JUPITER_CA && JUPITER_CA - jupiter.jumpJd < 3, `jumps to ${JUPITER_CA - jupiter.jumpJd} days before`);
  assert.equal(jupiter.jd, JUPITER_CA);
});
