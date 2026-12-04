import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createVoyager, nextStop, paceSpeed } from '../src/astro/voyager.js';
import { currentMilestone } from '../src/astro/flight.js';
import { milestones } from '../src/astro/voyager2.js';
import { heliocentricPositions, AU_KM } from '../src/astro/ephemeris.js';
import { mapHeliocentric } from '../src/scale.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { jdFromDate } from '../src/astro/time.js';
import { len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/voyager2.json', import.meta.url), 'utf8'));
const voyager = createVoyager(data);
const CA = Object.fromEntries(['jupiter', 'saturn', 'uranus', 'neptune'].map((id) => [id, data.events[id].jd]));
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const PLANETS = Object.keys(CA);
const distanceTo = (id, jd) => len(sub(voyager.positionKm(jd), heliocentricPositions(jd)[id]));
const shownDistanceTo = (id, jd, t) => len(sub(voyager.displayKm(jd, t), mapHeliocentric(heliocentricPositions(jd)[id], t)));

test('Voyager 2 passes each of the app\'s four giant planets at the real flyby distance', () => {
  // The mission timeline: closest approaches, with the distance from the planet's centre.
  // (The "570,000 km" often quoted for Jupiter fits neither this nor JPL's trajectory.)
  const record = {
    jupiter: [utc(1979, 6, 9, 22, 29), 721670],
    saturn: [utc(1981, 7, 26, 3, 24), 161000],
    uranus: [utc(1986, 0, 24, 17, 59), 107000],
    neptune: [utc(1989, 7, 25, 3, 56), 29240],
  };
  for (const [id, [when, km]] of Object.entries(record)) {
    assert.ok(Math.abs(CA[id] - when) < 0.01, `${id}: closest approach at JD ${CA[id]}`);
    const d = distanceTo(id, CA[id]);
    assert.ok(Math.abs(d - km) < 0.01 * km, `${id}: ${d} km, NASA ${km} km`);
  }
});

test('at true scale Voyager 2 passes the app\'s Triton as it did, 39,800 km out on 25 August 1989', () => {
  let best = { km: Infinity };
  for (let jd = utc(1989, 7, 25, 6); jd < utc(1989, 7, 25, 12); jd += 1 / 1440) {
    const planets = heliocentricPositions(jd);
    const km = len(sub(voyager.positionKm(jd, planets), planets.triton));
    if (km < best.km) best = { km, jd };
  }
  assert.ok(Math.abs(best.km - 39800) < 500, `${best.km} km`);
  assert.ok(Math.abs(best.jd - utc(1989, 7, 25, 9, 10)) < 5 / 1440, `JD ${best.jd}`); // NASA: 09:10 UTC
});

test('Voyager 2 leaves from the app\'s Earth', () => {
  const first = data.tracks.earth.slice(1, 4);
  assert.ok(Math.abs(distanceTo('earth', voyager.launchJd) - len(first)) < 1, 'anchored to Earth at launch');
  assert.ok(len(first) < 60000, `starts ${len(first)} km from Earth's centre`);
  assert.ok(distanceTo('earth', voyager.launchJd + 2) > 1e6, 'two days later it is far past the Moon');
});

test('between and beyond the planets Voyager 2 is where JPL puts it', () => {
  const au = (jd) => len(voyager.positionKm(jd)) / AU_KM;
  // NASA: it crossed into interstellar space on 5 November 2018, about 119 AU from the Sun.
  assert.ok(Math.abs(au(utc(2018, 10, 5)) - 119) < 0.6, `2018: ${au(utc(2018, 10, 5))} AU`);
  // About 15.3 km/s today (3.2 AU per year), below the ecliptic plane.
  assert.ok(Math.abs(voyager.speedKmS(utc(2026, 10, 30)) - 15.3) < 0.2, `${voyager.speedKmS(utc(2026, 10, 30))} km/s`);
  assert.ok(voyager.positionKm(utc(2026, 10, 30))[2] < -50 * AU_KM, 'heading south out of the plane of the planets');
});

test('the path has no jumps where the planet-anchored and Sun-centred tracks blend', () => {
  const step = 10 / 1440;
  const spans = [[voyager.launchJd, voyager.launchJd + 30], ...PLANETS.map((id) => [CA[id] - 75, CA[id] + 75])];
  for (const [from, to] of spans) {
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

test('at true scale the display position is the true position', () => {
  for (const jd of [voyager.launchJd + 0.1, CA.jupiter, CA.uranus + 3, CA.neptune, utc(2000, 0, 1)]) {
    assert.deepEqual(voyager.displayKm(jd, 1), voyager.positionKm(jd));
  }
});

test('the shown path never enters a planet, in any scale', () => {
  for (const t of [0, 0.3, 0.7, 1]) {
    for (const jd of voyager.times) {
      for (const id of ['earth', ...PLANETS]) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > 1.02 * BODY_BY_ID[id].equatorialRadiusKm, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
    }
  }
});

test('in the viewable scale the Saturn flyby stays outside the rings', () => {
  // The F ring, the outermost one drawn, ends 140,180 km from Saturn's centre.
  for (let jd = CA.saturn - 3; jd < CA.saturn + 3; jd += 1 / 144) {
    const d = shownDistanceTo('saturn', jd, 0);
    assert.ok(d > 145000, `${d} km from Saturn at JD ${jd}`);
  }
});

test('in the viewable scale Voyager 2 steadily closes in on a planet, then steadily leaves', () => {
  for (const t of [0, 0.5]) {
    for (const id of PLANETS) {
      const ca = CA[id];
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

test('the shown path moves smoothly through the flybys in the viewable scale', () => {
  // No step may be wildly longer than its neighbours. Ten-minute steps: the passes
  // of Uranus and Neptune are over in a couple of hours.
  for (const id of PLANETS) {
    const steps = [];
    let prev = voyager.displayKm(CA[id] - 20, 0);
    for (let jd = CA[id] - 20 + 1 / 144; jd < CA[id] + 20; jd += 1 / 144) {
      const p = voyager.displayKm(jd, 0);
      steps.push(len(sub(p, prev)));
      prev = p;
    }
    for (let i = 1; i < steps.length; i++) {
      const ratio = steps[i] / steps[i - 1];
      assert.ok(ratio < 1.5 && ratio > 1 / 1.5, `${id}: step ${i} changes by ×${ratio}`);
    }
  }
});

test('in the viewable scale the flybys are drawn in close, the Neptune pass skimming the planet as it did', () => {
  const radii = (id, t) => shownDistanceTo(id, CA[id], t) / BODY_BY_ID[id].equatorialRadiusKm;
  assert.ok(radii('jupiter', 0) > 1.5 && radii('jupiter', 0) < 2.5, `Jupiter pass shown at ${radii('jupiter', 0)} radii (really 10.1)`);
  assert.ok(radii('uranus', 0) > 1.5 && radii('uranus', 0) < 2.5, `Uranus pass shown at ${radii('uranus', 0)} radii (really 4.2)`);
  // Really 1.18 radii, 4,950 km above the clouds: nearer than the room the other planets are given.
  assert.ok(radii('neptune', 0) > 1.1 && radii('neptune', 0) < 1.35, `Neptune pass shown at ${radii('neptune', 0)} radii (really 1.18)`);
});

test('the next stop is each giant planet in turn, then nothing', () => {
  const stop = (jd) => nextStop(data.events, jd);
  assert.deepEqual(stop(voyager.launchJd), { body: 'jupiter', jd: CA.jupiter });
  assert.equal(stop(CA.jupiter + 3).body, 'jupiter', 'held a few days after passing');
  assert.deepEqual(stop(CA.jupiter + 10), { body: 'saturn', jd: CA.saturn });
  assert.deepEqual(stop(CA.saturn + 10), { body: 'uranus', jd: CA.uranus });
  assert.deepEqual(stop(CA.uranus + 10), { body: 'neptune', jd: CA.neptune });
  assert.equal(stop(CA.neptune + 10), null);
});

test('between the outer planets the clock runs a month a second, and a year a second once Neptune is behind', () => {
  const AU = AU_KM;
  assert.equal(paceSpeed({ nearestKm: 400000, sunDistanceKm: 19 * AU, flybyAhead: true }), 3600); // a flyby: 1 hour/s
  assert.equal(paceSpeed({ nearestKm: 3e8, sunDistanceKm: 3 * AU, flybyAhead: true }), 604800); // toward Jupiter: 1 week/s
  assert.equal(paceSpeed({ nearestKm: 1e9, sunDistanceKm: 15 * AU, flybyAhead: true }), 2629800); // toward Uranus: 1 month/s
  assert.equal(paceSpeed({ nearestKm: 6e9, sunDistanceKm: 40 * AU, flybyAhead: false }), 31557600); // nothing ahead: 1 year/s
});

test('milestones are in flight order and the current one is the latest reached', () => {
  const now = utc(2026, 10, 30);
  const list = milestones(data.events, now);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'jupiter', 'saturn', 'uranus', 'neptune', 'interstellar', 'today']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} is after ${list[i - 1].id}`);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(voyager.launchJd - 1), null);
  assert.equal(current(voyager.launchJd + 100), 'launch');
  assert.equal(current(CA.uranus + 1), 'uranus');
  assert.equal(current(utc(2000, 0, 1)), 'neptune');
  assert.equal(current(utc(2018, 10, 6)), 'interstellar');
  assert.equal(current(now + 1), 'today');
});

test('jumping to a flyby lands shortly before the closest approach', () => {
  const list = milestones(data.events, utc(2026, 10, 30));
  for (const id of PLANETS) {
    const m = list.find((x) => x.id === id);
    assert.ok(m.jumpJd < CA[id] && CA[id] - m.jumpJd < 3, `${id}: jumps to ${CA[id] - m.jumpJd} days before`);
    assert.equal(m.jd, CA[id]);
  }
});
