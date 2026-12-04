import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createParker, paceSpeed, milestones, sunlightFactor, nextStop, SOLAR_RADIUS_KM } from '../src/astro/parker.js';
import { currentMilestone } from '../src/astro/flight.js';
import { heliocentricPositions, AU_KM } from '../src/astro/ephemeris.js';
import { mapHeliocentric, sunRadiusKm } from '../src/scale.js';
import { jdFromDate } from '../src/astro/time.js';
import { BODY_BY_ID } from '../src/data/bodies.js';
import { len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/parker.json', import.meta.url), 'utf8'));
const parker = createParker(data);
const { venus: FLYBYS, perihelia: PERIHELIA } = data.events;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const MINUTE = 1 / 1440;
const TODAY = utc(2026, 10, 29);
const distanceTo = (id, jd) => len(sub(parker.positionKm(jd), heliocentricPositions(jd)[id]));
const shownDistanceTo = (id, jd, t) => len(sub(parker.displayKm(jd, t), mapHeliocentric(heliocentricPositions(jd)[id], t)));
const solarRadii = (jd) => len(parker.positionKm(jd)) / SOLAR_RADIUS_KM;

test('seven Venus flybys, passing the app\'s Venus at the distances JPL has', () => {
  assert.equal(FLYBYS.length, 7);
  for (const f of FLYBYS) {
    const d = distanceTo('venus', f.jd);
    assert.ok(Math.abs(d - f.distanceKm) < 1, `${d} km vs ${f.distanceKm}`);
    assert.ok(f.distanceKm > BODY_BY_ID.venus.equatorialRadiusKm + 300 && f.distanceKm < 11000, `${f.distanceKm} km`);
  }
  // NASA: the first on 3 October 2018, the last on 6 November 2024, 376 km above the surface.
  assert.ok(Math.abs(FLYBYS[0].jd - utc(2018, 9, 3, 8, 44)) < 30 * MINUTE);
  assert.ok(Math.abs(FLYBYS[6].jd - utc(2024, 10, 6, 18, 42)) < 30 * MINUTE);
  assert.equal(Math.round(FLYBYS[6].distanceKm - 6051.8), 376);
});

test('the passes by the Sun come in at the distances of the mission plan', () => {
  // JPL lists 24 perihelia in the prime mission, the last on 19 June 2025.
  const prime = PERIHELIA.filter((p) => p.jd < utc(2025, 5, 25));
  assert.equal(prime.length, 24);
  assert.ok(Math.abs(prime[0].jd - utc(2018, 10, 6, 3, 27)) < 10 * MINUTE, 'the first on 6 November 2018');
  assert.ok(Math.abs(prime[0].distanceKm - 24.8e6) < 0.05e6, `first at ${prime[0].distanceKm} km`);
  // The record pass: 24 December 2024, about 6.1 million km above the surface (NASA: 3.8 million miles), about 430,000 mph.
  const record = prime[21];
  assert.ok(Math.abs(record.jd - utc(2024, 11, 24, 11, 53)) < 20 * MINUTE, 'on 24 December 2024');
  assert.ok(Math.abs((record.distanceKm - SOLAR_RADIUS_KM) / 1e6 - 6.15) < 0.1, `${record.distanceKm} km`);
  assert.ok(Math.abs(record.speedKmS - 191) < 1.5, `${record.speedKmS} km/s`);
  for (let i = 1; i < PERIHELIA.length; i++) assert.ok(PERIHELIA[i].distanceKm <= PERIHELIA[i - 1].distanceKm + 5000, `pass ${i + 1} is no farther out`);
});

test('it beat Helios 2\'s record when NASA says it did', () => {
  // NASA: about 1:04 p.m. EDT on 29 October 2018.
  assert.ok(Math.abs(data.events.recordBroken - utc(2018, 9, 29, 17, 4)) < 10 * MINUTE);
});

test('it crossed into the corona at about 19 solar radii', () => {
  // Kasper et al. 2021: from 09:33 UT on 28 April 2021, for five hours, around 18.8 solar radii.
  const corona = milestones(data.events, TODAY).find((m) => m.id === 'corona');
  for (const jd of [corona.jd, corona.jd + 5 / 24]) assert.ok(solarRadii(jd) > 18 && solarRadii(jd) < 20, `${solarRadii(jd)} solar radii`);
});

test('Parker leaves from the app\'s Earth and waits there before launch', () => {
  const first = data.tracks.earth.slice(1, 4);
  assert.ok(Math.abs(distanceTo('earth', parker.launchJd) - len(first)) < 1, 'anchored to Earth at launch');
  assert.ok(len(first) < 20000, `starts ${len(first)} km from Earth's centre`);
  assert.ok(Math.abs(distanceTo('earth', parker.launchJd - 30) - len(first)) < 1, 'waits at Earth');
  assert.ok(distanceTo('earth', parker.launchJd + 2) > 1e6, 'two days later it is far past the Moon');
});

test('after JPL\'s data ends it keeps looping past the Sun every 88 days', () => {
  const r = [];
  const STEP = 0.05;
  for (let jd = parker.endJd; jd < parker.endJd + 400; jd += STEP) r.push(solarRadii(jd));
  assert.ok(Math.abs(Math.min(...r) - 9.86) < 0.05, `closest ${Math.min(...r)} solar radii`);
  assert.ok(Math.max(...r) < 0.75 * AU_KM / SOLAR_RADIUS_KM, `farthest ${Math.max(...r)} solar radii`);
  const dips = [];
  r.forEach((x, i) => { if (i > 0 && i < r.length - 1 && x < r[i - 1] && x <= r[i + 1]) dips.push(i * STEP); });
  assert.ok(dips.length >= 4, `${dips.length} passes in 400 days`);
  for (let i = 1; i < dips.length; i++) assert.ok(Math.abs(dips[i] - dips[i - 1] - 88) < 1, `${dips[i] - dips[i - 1]} days apart`);
});

test('the path has no jumps where the planet-anchored and Sun-centred tracks blend', () => {
  const step = 10 * MINUTE;
  for (const [from, to] of [[parker.launchJd, parker.launchJd + 15], ...FLYBYS.map((f) => [f.jd - 6, f.jd + 6])]) {
    let prev = parker.positionKm(from);
    for (let jd = from + step; jd < to; jd += step) {
      const p = parker.positionKm(jd);
      const kmS = len(sub(p, prev)) / 600;
      const want = parker.speedKmS(jd - step / 2);
      assert.ok(Math.abs(kmS - want) < 2.5, `step speed ${kmS} vs ${want} km/s at JD ${jd}`);
      prev = p;
    }
  }
});

test('at true scale the display position is the true position', () => {
  for (const jd of [parker.launchJd + 0.1, FLYBYS[2].jd, PERIHELIA[21].jd, TODAY]) {
    assert.deepEqual(parker.displayKm(jd, 1), parker.positionKm(jd));
  }
});

test('the shown path never enters the Sun, Venus or Earth, in any scale', () => {
  for (const t of [0, 0.3, 0.7, 1]) {
    for (const jd of parker.times) {
      const sun = len(parker.displayKm(jd, t));
      assert.ok(sun > 1.05 * sunRadiusKm(t), `inside the Sun at JD ${jd}, t=${t}: ${sun} km`);
      for (const id of ['venus', 'earth']) {
        const d = shownDistanceTo(id, jd, t);
        assert.ok(d > 1.05 * BODY_BY_ID[id].equatorialRadiusKm, `inside ${id} at JD ${jd}, t=${t}: ${d} km`);
      }
    }
  }
});

test('in the viewable scale a Venus flyby is a steady approach and departure', () => {
  for (const f of FLYBYS) {
    let prev = shownDistanceTo('venus', f.jd - 5, 0);
    for (let jd = f.jd - 5 + 0.05; jd <= f.jd - 0.01; jd += 0.05) {
      const d = shownDistanceTo('venus', jd, 0);
      assert.ok(d < prev, `receding ${f.jd - jd} days before the flyby of JD ${f.jd}`);
      prev = d;
    }
  }
});

test('sunlight is as strong as at Earth at 1 AU, and about 475 times that at the closest', () => {
  assert.ok(Math.abs(sunlightFactor(AU_KM) - 1) < 1e-12);
  assert.ok(Math.abs(sunlightFactor(PERIHELIA[21].distanceKm) - 475) < 5);
});

test('the clock runs to keep each loop round the Sun about the same on screen', () => {
  const pass = PERIHELIA[22];
  // At the closest, a few hours a second; at the far end, a month a second.
  assert.equal(paceSpeed({ angularRate: parker.angularRate(pass.jd), nearestKm: 1e8 }), 10800);
  assert.equal(paceSpeed({ angularRate: parker.angularRate(pass.jd + 44), nearestKm: 1e8 }), 2629800);
  // Near Venus it slows for the flyby.
  assert.equal(paceSpeed({ angularRate: 1e-7, nearestKm: 2e4 }), 600);
  assert.equal(paceSpeed({ angularRate: 1e-7, nearestKm: 2e5 }), 3600);
});

/** Seconds on screen to play from jd0 to jd1 on auto pace, frame by frame at 60 frames a second. */
function playSeconds(jd0, jd1) {
  let seconds = 0;
  for (let jd = jd0; jd < jd1;) {
    const speed = paceSpeed({ angularRate: parker.angularRate(jd), nearestKm: parker.nearest(jd).distanceKm });
    const step = Math.min(jd1 - jd, speed / 60 / 86400);
    seconds += (step * 86400) / speed;
    jd += step;
  }
  return seconds;
}

test('on auto pace a loop takes about 20 seconds, a Venus flyby as long, the whole flight about 13 minutes', () => {
  const loop = playSeconds(PERIHELIA[22].jd, PERIHELIA[23].jd);
  assert.ok(loop > 15 && loop < 25, `${loop} s per loop`);
  const flyby = playSeconds(FLYBYS[6].jd - 3, FLYBYS[6].jd + 3);
  assert.ok(flyby > 15 && flyby < 30, `${flyby} s for the flyby`);
  const flight = playSeconds(parker.launchJd, TODAY);
  assert.ok(flight > 10 * 60 && flight < 16 * 60, `${flight / 60} min from launch to today`);
});

test('milestones are in flight order and the current one is the latest reached', () => {
  const list = milestones(data.events, TODAY);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'venus1', 'firstPass', 'corona', 'venus7', 'closest', 'today']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jumpJd > list[i - 1].jumpJd, `${list[i].id} is after ${list[i - 1].id}`);
  const current = (jd) => currentMilestone(list, jd)?.id ?? null;
  assert.equal(current(parker.launchJd - 1), null);
  assert.equal(current(parker.launchJd + 10), 'launch');
  assert.equal(current(FLYBYS[0].jd), 'venus1');
  assert.equal(current(utc(2022, 0, 1)), 'corona');
  assert.equal(current(utc(2025, 0, 1)), 'closest');
  assert.equal(current(TODAY + 1), 'today');
});

test('the milestones quote the flight as JPL has it', () => {
  const text = Object.fromEntries(milestones(data.events, TODAY).map((m) => [m.id, m.text]));
  const closest = PERIHELIA[21];
  assert.match(text.venus1, /2,429 km above Venus/);
  assert.match(text.firstPass, /24\.8 million km from the Sun's centre at 95 km\/s/);
  assert.match(text.venus7, /376 km above Venus/);
  assert.ok(text.closest.includes(`${((closest.distanceKm - SOLAR_RADIUS_KM) / 1e6).toFixed(2)} million km above the Sun's surface at 191 km/s (687,000 km/h)`), text.closest);
});

test('the next stop is the next Venus flyby or pass by the Sun, held for a day after passing', () => {
  const stop = (jd) => nextStop(data.events, jd);
  assert.deepEqual(stop(parker.launchJd), { body: 'venus', jd: FLYBYS[0].jd });
  assert.deepEqual(stop(FLYBYS[0].jd + 0.5), { body: 'venus', jd: FLYBYS[0].jd });
  assert.deepEqual(stop(FLYBYS[0].jd + 1.5), { body: 'sun', jd: PERIHELIA[0].jd });
  // Between the last flyby and the record pass, and after it, only the Sun is ahead.
  assert.deepEqual(stop(FLYBYS[6].jd + 2), { body: 'sun', jd: PERIHELIA[21].jd });
  assert.deepEqual(stop(PERIHELIA[21].jd + 2), { body: 'sun', jd: PERIHELIA[22].jd });
  assert.deepEqual(stop(parker.endJd + 100), { body: 'sun', jd: null });
});

test('jumping to a flyby or a pass lands shortly before it', () => {
  for (const m of milestones(data.events, TODAY).filter((x) => ['venus1', 'firstPass', 'venus7', 'closest'].includes(x.id))) {
    assert.ok(m.jumpJd < m.jd && m.jd - m.jumpJd <= 2, `${m.id}: ${m.jd - m.jumpJd} days before`);
  }
});
