import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIss } from '../src/astro/iss.js';
import { equToEcl, eclToScene } from '../src/astro/frames.js';
import { len, sub } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/iss.json', import.meta.url), 'utf8'));
const iss = createIss(data);
const MINUTE = 1 / 1440;

test('the station is where JPL has it, within a day of the element set', () => {
  // JPL Horizons, ISS (-125544) from the same element set by full SGP4, geocentric, J2000
  // equator, km, at UT times (the element set's time scale, and the app's).
  const refs = [
    [2461377.0, -3332.709012, -3920.345900, 4424.240933],
    [2461377.5, -5888.212083, 1843.751707, -2862.419343],
    [2461378.0, 3386.621608, 3727.810669, -4575.175214],
    [2461378.5, 5878.370162, -2158.876403, 2625.334045],
    [2461379.0, -3439.541327, -3514.162742, 4675.949548],
  ];
  for (const [jd, ...equ] of refs) {
    const want = eclToScene(equToEcl(equ));
    const miss = len(sub(iss.positionKm(jd), want));
    assert.ok(miss < 30, `${miss.toFixed(1)} km off at JD ${jd}`);
  }
});

test('about 420 km up at 7.7 km/s, sixteen orbits a day', () => {
  for (let jd = data.epochJd; jd < data.epochJd + 1; jd += 7 * MINUTE) {
    const h = iss.altitudeKm(jd);
    assert.ok(h > 395 && h < 440, `${h} km up`);
  }
  assert.ok(Math.abs(iss.speedKmS(data.epochJd) - 7.66) < 0.05, `${iss.speedKmS(data.epochJd)} km/s`);
  assert.ok(Math.abs(iss.periodMinutes - 92.9) < 0.3, `${iss.periodMinutes} min`);
});

test('the ground track stays within 51.6° of the equator and shifts west each orbit', () => {
  let maxLat = 0;
  for (let jd = data.epochJd; jd < data.epochJd + 1; jd += MINUTE) maxLat = Math.max(maxLat, Math.abs(iss.subpoint(jd).latDeg));
  assert.ok(maxLat > 51 && maxLat < 52, `${maxLat}°`);
  // An orbit later the station is over a point about 23° further west (Earth turned under it).
  const a = iss.subpoint(data.epochJd), b = iss.subpoint(data.epochJd + iss.periodMinutes * MINUTE);
  const west = (((a.lonDeg - b.lonDeg) % 360) + 360) % 360;
  assert.ok(Math.abs(b.latDeg - a.latDeg) < 0.5, 'same latitude an orbit later');
  assert.ok(west > 22 && west < 24, `${west}° west`);
});

test('sunsets and sunrises come in turn, once an orbit unless the orbit stays in sunlight', () => {
  let jd = data.epochJd;
  const changes = [];
  while (jd < data.epochJd + 1) {
    const next = iss.nextLightChange(jd);
    if (!next) break;
    // Just before it the light is one way, just after the other.
    assert.equal(iss.inShadow(next.jd - 5 / 86400), next.kind === 'sunrise');
    assert.equal(iss.inShadow(next.jd + 5 / 86400), next.kind === 'sunset');
    changes.push(next);
    jd = next.jd + 1 / 86400;
  }
  for (let i = 1; i < changes.length; i++) assert.notEqual(changes[i].kind, changes[i - 1].kind);
  const sunsets = changes.filter((c) => c.kind === 'sunset').length;
  assert.ok(sunsets === 0 || (sunsets >= 15 && sunsets <= 16), `${sunsets} sunsets in a day`);
});

test('sunlight fades out over a few seconds at sunset, and back at sunrise', () => {
  let next = iss.nextLightChange(data.epochJd);
  if (next.kind === 'sunrise') next = iss.nextLightChange(next.jd + 1 / 86400);
  const s = 1 / 86400;
  assert.equal(iss.sunlight(next.jd - 60 * s), 1);
  assert.equal(iss.sunlight(next.jd + 60 * s), 0);
  const mid = iss.sunlight(next.jd);
  assert.ok(mid > 0.2 && mid < 0.8, `${mid} at the moment of sunset`);
  let prev = 1;
  for (let k = -20; k <= 20; k++) {
    const f = iss.sunlight(next.jd + k * s);
    assert.ok(f <= prev + 1e-12, 'only ever darker through a sunset');
    prev = f;
  }
});
