// Downloads Voyager 1's flown trajectory from JPL Horizons and packs it into
// data/voyager1.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-voyager.mjs
//
// Four tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun
// for the whole flight, and one around Earth, Jupiter and Saturn for the weeks
// near each. The app's planets are only approximately where the real ones
// were, so close to a planet the path has to be anchored to that planet.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize } from '../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'voyager1.json');
const VOYAGER_1 = '-31';
const LIGHT_DAY_KM = 299792.458 * 86400;

async function vectors(center, start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${VOYAGER_1}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
    CENTER: `'${center}'`, START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: `'${step}'`,
    REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', VEC_TABLE: '2', CSV_FORMAT: 'YES', OUT_UNITS: 'KM-S',
  });
  const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': 'solar-system-sim' } });
  if (!res.ok) throw new Error(`Horizons: HTTP ${res.status}`);
  const text = await res.text();
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) throw new Error(`Horizons returned no data for ${center} ${start}..${stop}:\n${text.slice(0, 600)}`);
  return body.trim().split('\n').map((line) => {
    const c = line.split(',');
    return [Number(c[0]), ...c.slice(2, 8).map(Number)];
  });
}

/** Several time spans at different steps, merged into one flat, sorted track. */
async function track(center, spans) {
  const byTime = new Map();
  for (const [start, stop, step] of spans) {
    for (const row of await vectors(center, start, stop, step)) byTime.set(row[0].toFixed(6), row);
    console.log(`  ${center}  ${start} → ${stop}  every ${step}`);
  }
  const rows = [...byTime.values()].sort((a, b) => a[0] - b[0]);
  return rows.flatMap(([jd, x, y, z, vx, vy, vz]) => [
    Number(jd.toFixed(6)), ...[x, y, z].map((n) => Number(n.toFixed(1))), ...[vx, vy, vz].map((n) => Number(n.toFixed(7))),
  ]);
}

const LAUNCH = '1977-09-05 14:00'; // the first full minute Horizons covers, an hour after lift-off
const tracks = {
  sun: await track('500@10', [
    [LAUNCH, '1977-09-08 14:00', '1 h'],
    ['1977-09-08 14:00', '1979-01-20', '2 d'],
    ['1979-01-20', '1979-04-20', '6 h'],
    ['1979-04-20', '1980-10-01', '2 d'],
    ['1980-10-01', '1980-12-25', '6 h'],
    ['1980-12-25', '1990-01-01', '10 d'],
    ['1990-01-01', '2030-01-01', '30 d'],
  ]),
  earth: await track('500@399', [
    [LAUNCH, '1977-09-05 20:00', '2 m'],
    ['1977-09-05 20:00', '1977-09-08 14:00', '30 m'],
    ['1977-09-08 14:00', '1977-09-25', '6 h'],
  ]),
  jupiter: await track('500@599', [
    ['1979-01-20', '1979-04-20', '6 h'],
    ['1979-02-28', '1979-03-10', '1 h'],
    ['1979-03-04 12:00', '1979-03-06 12:00', '10 m'],
  ]),
  saturn: await track('500@699', [
    ['1980-10-01', '1980-12-25', '6 h'],
    ['1980-11-07', '1980-11-18', '1 h'],
    ['1980-11-12', '1980-11-14', '10 m'],
  ]),
};

const closestApproach = (rows) => {
  const t = createTrack(rows);
  const dist = (jd) => Math.hypot(...t.at(jd));
  let best = t.start;
  for (const jd of t.times) if (dist(jd) < dist(best)) best = jd;
  const jd = minimize(dist, best - 0.02, best + 0.02);
  return { jd: Number(jd.toFixed(6)), distanceKm: Math.round(dist(jd)) };
};

// The moment Voyager's distance from Earth first reaches one light-day.
const geocentric = await vectors('500@399', '2026-06-01', '2027-06-01', '6 h');
const far = geocentric.findIndex((r) => Math.hypot(r[1], r[2], r[3]) >= LIGHT_DAY_KM);
let lightDay = null;
if (far > 0) {
  const [a, b] = [geocentric[far - 1], geocentric[far]];
  const [da, db] = [a, b].map((r) => Math.hypot(r[1], r[2], r[3]));
  lightDay = Number((a[0] + ((LIGHT_DAY_KM - da) / (db - da)) * (b[0] - a[0])).toFixed(4));
}

const events = {
  launch: tracks.sun[0],
  jupiter: closestApproach(tracks.jupiter),
  saturn: closestApproach(tracks.saturn),
  lightDay,
};

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Voyager 1 spacecraft (-31)',
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
const count = Object.values(tracks).reduce((n, rows) => n + rows.length / 7, 0);
console.log(`${count} samples → data/voyager1.json`);
console.log(events);
