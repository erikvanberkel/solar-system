import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createArtemis, milestones, paceSpeed } from '../src/astro/artemis.js';
import { milestoneSlow, currentMilestone } from '../src/astro/flight.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { moonOffsetFactor, mapHeliocentric } from '../src/scale.js';
import { jdFromDate } from '../src/astro/time.js';
import { len, sub, assertClose } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/artemis1.json', import.meta.url), 'utf8'));
const orion = createArtemis(data);
const { events } = data;
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const MINUTE = 1 / 1440;
const MOON_RADIUS_KM = 1737.4;
const EARTH_RADIUS_KM = 6378.1;
const moonGeo = (jd) => {
  const p = heliocentricPositions(jd);
  return sub(p.moon, p.earth);
};
const shownMoonGeo = (jd, t) => moonGeo(jd).map((c) => c * moonOffsetFactor(t));

test('both lunar flybys pass about 130 km above the app\'s Moon', () => {
  // NASA: 130 km (81 miles) at 12:57 UTC on 21 November; 127 km (79 miles) on 5 December.
  const [out, back] = events.flybys;
  assert.ok(Math.abs(out.jd - utc(2022, 10, 21, 12, 57)) < 5 * MINUTE, `outbound at JD ${out.jd}`);
  assert.ok(Math.abs(back.jd - utc(2022, 11, 5, 16, 43)) < 5 * MINUTE, `return at JD ${back.jd}`);
  for (const [f, km] of [[out, 130], [back, 127]]) {
    const up = len(sub(orion.geoKm(f.jd), moonGeo(f.jd))) - MOON_RADIUS_KM;
    assert.ok(Math.abs(up - km) < 6, `${up} km up, NASA ${km}`);
  }
});

test('the farthest point, 432,210 km from Earth\'s surface on 28 November', () => {
  assert.ok(Math.abs(events.farthest.jd - utc(2022, 10, 28, 21, 6)) < 0.05);
  assert.ok(Math.abs(events.farthest.distanceKm - EARTH_RADIUS_KM - 432210) < 50, `${events.farthest.distanceKm} km from the centre`);
  // Near the Moon the path hangs on the app's Moon, which is within about a thousand km of the real one.
  const fromSurface = len(orion.geoKm(events.farthest.jd)) - EARTH_RADIUS_KM;
  assert.ok(Math.abs(fromSurface - 432210) < 2000, `${fromSurface} km in the app`);
});

test('the flight ends a minute before entry, near 11 km/s and above the atmosphere', () => {
  // NASA: entry interface, 122 km up, at 17:20 UTC on 11 December; JPL's trajectory stops a minute short.
  assert.ok(Math.abs(orion.endJd - utc(2022, 11, 11, 17, 19)) < 2 * MINUTE);
  assert.ok(Math.abs(orion.speedKmS(orion.endJd) - 11) < 0.3, `${orion.speedKmS(orion.endJd)} km/s`);
  const up = len(orion.geoKm(orion.endJd)) - EARTH_RADIUS_KM;
  assert.ok(up > 122 && up < 300, `${up} km up`);
});

test('no jump where the track round the Moon is blended in and out', () => {
  const rows = data.tracks.moon;
  for (const jd of [rows[0], rows[rows.length - 7]]) {
    const step = 1e-6;
    const gap = len(sub(orion.geoKm(jd + step), orion.geoKm(jd - step)));
    const motion = len(sub(orion.geoKm(jd + 3 * step), orion.geoKm(jd + step)));
    assert.ok(gap < motion + 0.5, `${gap - motion} km jump at JD ${jd}`);
  }
});

test('at true scale the shown position is the true one', () => {
  for (const jd of [orion.startJd + 0.1, events.flybys[0].jd, events.farthest.jd]) {
    assert.deepEqual(orion.shownGeoKm(jd, 1), orion.geoKm(jd));
  }
});

test('in the viewable scale the flybys are shown at their real height above the Moon', () => {
  for (const f of events.flybys) {
    for (const dt of [-10, 0, 10]) {
      const jd = f.jd + dt * MINUTE;
      const shown = len(sub(orion.shownGeoKm(jd, 0), shownMoonGeo(jd, 0)));
      const real = len(sub(orion.geoKm(jd), moonGeo(jd)));
      assert.ok(Math.abs(shown - real) < 0.01 * real, `shown ${shown} km from the Moon, really ${real}`);
    }
  }
});

test('the shown path never enters Earth or the Moon, and circles the Moon in the distant orbit', () => {
  for (const t of [0, 0.5, 1]) {
    for (let jd = orion.startJd; jd < orion.endJd - 0.01; jd += 10 * MINUTE) {
      const g = orion.shownGeoKm(jd, t);
      assert.ok(len(g) > EARTH_RADIUS_KM, `inside Earth at JD ${jd}, t=${t}`);
      assert.ok(len(sub(g, shownMoonGeo(jd, t))) > MOON_RADIUS_KM, `inside the Moon at JD ${jd}, t=${t}`);
    }
  }
  // Between the two burns that enter and leave it, the distant orbit stays clear round the shown Moon,
  // well inside the Moon's shown distance from Earth.
  const moonShownKm = len(shownMoonGeo(utc(2022, 10, 29), 0));
  for (let jd = utc(2022, 10, 26); jd < utc(2022, 11, 1, 21); jd += 0.1) {
    const d = len(sub(orion.shownGeoKm(jd, 0), shownMoonGeo(jd, 0)));
    assert.ok(d > 2 * MOON_RADIUS_KM && d < 0.5 * moonShownKm, `${d} km from the shown Moon`);
  }
});

test('the shown distance from the Moon grows with the real one', () => {
  // Leaving the outbound flyby, the shown path heads steadily away from the Moon.
  let prevShown = 0, prevReal = 0;
  for (let jd = events.flybys[0].jd + 5 * MINUTE; jd < events.flybys[0].jd + 3; jd += 5 * MINUTE) {
    const real = len(sub(orion.geoKm(jd), moonGeo(jd)));
    const shown = len(sub(orion.shownGeoKm(jd, 0), shownMoonGeo(jd, 0)));
    if (real > prevReal) assert.ok(shown > prevShown, `shown ${shown} after ${prevShown} at JD ${jd}`);
    prevShown = shown;
    prevReal = real;
  }
});

test('the shown flight sits with the shown Earth', () => {
  const jd = orion.startJd + 1;
  const p = heliocentricPositions(jd);
  const shown = orion.displayKm(jd, 0, p);
  const e = mapHeliocentric(p.earth, 0);
  assertClose(shown, [0, 1, 2].map((k) => e[k] + orion.shownGeoKm(jd, 0, p)[k]), 1e-6);
});

test('milestones are in order, each jumped to a little before it', () => {
  const list = milestones(events);
  assert.deepEqual(list.map((m) => m.id), ['launch', 'flyby', 'dro', 'farthest', 'leaveDro', 'returnFlyby', 'splashdown']);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd, `${list[i].id} after ${list[i - 1].id}`);
  for (const m of list) {
    assert.ok(m.jumpJd <= m.jd && m.jumpJd >= orion.startJd, `${m.id} jumps to JD ${m.jumpJd}`);
    assert.ok(m.text.length > 80, `${m.id} has a story`);
  }
  assert.equal(currentMilestone(list, utc(2022, 10, 27))?.id, 'dro');
});

test('Auto pace plays the 25 days in a few minutes, slowing for each flyby', () => {
  const list = milestones(events);
  const speedAt = (jd) => paceSpeed({ fromEarthKm: orion.fromEarthKm(jd), fromMoonKm: orion.fromMoonKm(jd), slowTo: milestoneSlow(list, jd) });
  const seconds = (from, to) => {
    let s = 0;
    for (let jd = from; jd < to; s += 1 / 30) jd += speedAt(jd) / 30 / 86400;
    return s;
  };
  const total = seconds(orion.startJd, orion.endJd);
  assert.ok(total > 120 && total < 300, `${total} s in all`);
  for (const f of events.flybys) {
    const s = seconds(f.jd - 0.1, f.jd + 0.1);
    assert.ok(s > 8, `${s} s for the flyby`);
  }
});
