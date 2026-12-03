// Downloads New Horizons' flown trajectory from JPL Horizons and packs it into
// data/new-horizons.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-new-horizons.mjs
//
// All tracks are km and km/s in the ecliptic J2000 frame, at UTC times: one
// around the Sun for the whole flight, and one around Earth, Jupiter and Pluto
// for the weeks near each. The app's planets are only approximately where the
// real ones were, so close to one the path has to be anchored to it. The passes
// by Charon and Arrokoth, and the minutes in which Pluto hid the Sun and then
// Earth from the spacecraft, are worked out here from finer tracks not kept.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize } from '../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const SPACECRAFT = '-98';
const CENTERS = { sun: '500@10', earth: '500@399', jupiter: '500@599', pluto: '500@999', charon: '500@901', arrokoth: '500@2486958' };
const PLUTO_RADIUS_KM = 1188.3;
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'new-horizons.json');

// The first full minute Horizons covers, 52 minutes after lift-off at 19:00 UTC.
const LAUNCH = '2006-01-19 19:51';
const SPANS = {
  sun: [
    [LAUNCH, '2006-01-22 19:51', '1 h'],
    ['2006-01-22 19:51', '2007-01-15', '2 d'],
    ['2007-01-15', '2007-04-15', '6 h'],
    ['2007-04-15', '2015-05-01', '10 d'],
    ['2015-05-01', '2015-09-01', '6 h'],
    // Round the closest approach (the times match Pluto's track, so the drawn path gains no points).
    ['2015-07-13 12:00', '2015-07-15 12:00', '10 m'],
    ['2015-09-01', '2018-12-01', '10 d'],
    ['2018-12-01', '2019-02-01', '1 d'],
    ['2019-02-01', '2030-01-01', '30 d'],
  ],
  earth: [
    [LAUNCH, '2006-01-20 01:51', '2 m'],
    ['2006-01-20 01:51', '2006-01-22 19:51', '30 m'],
    ['2006-01-22 19:51', '2006-02-08', '6 h'],
  ],
  jupiter: [
    ['2007-01-15', '2007-04-15', '6 h'],
    ['2007-02-24', '2007-03-04', '1 h'],
  ],
  // The closest pass, 12,500 km above the ground: every 2 minutes for those hours.
  pluto: [
    ['2015-05-01', '2015-09-01', '6 h'],
    ['2015-07-10', '2015-07-18', '1 h'],
    ['2015-07-13 12:00', '2015-07-15 12:00', '10 m'],
    ['2015-07-14 09:00', '2015-07-14 15:00', '2 m'],
  ],
};

async function vectors(center, start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${SPACECRAFT}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
    CENTER: `'${center}'`, START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: `'${step}'`, TIME_TYPE: 'UT',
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

/** The closest approach in a track around a body: { jd, distanceKm, speedKmS } (speed relative to the body). */
function closestApproach(rows) {
  const t = createTrack(rows);
  const dist = (jd) => Math.hypot(...t.at(jd));
  let best = t.start;
  for (const jd of t.times) if (dist(jd) < dist(best)) best = jd;
  const jd = minimize(dist, best - 0.02, best + 0.02);
  return { jd: Number(jd.toFixed(6)), distanceKm: Math.round(dist(jd)), speedKmS: Number(Math.hypot(...t.state(jd).v).toFixed(2)) };
}

/**
 * When Pluto hid a body from the spacecraft: { start, end } (JD), from tracks
 * of the spacecraft around Pluto and around that body, at the same times.
 */
function hiddenByPluto(aroundPluto, aroundBody) {
  const margin = aroundPluto.map((row, i) => {
    const toPluto = row.slice(1, 4).map((x) => -x);
    const toBody = aroundBody[i].slice(1, 4).map((x) => -x);
    const [a, b] = [toPluto, toBody].map((v) => Math.hypot(...v));
    const cos = toPluto.reduce((s, x, k) => s + x * toBody[k], 0) / (a * b);
    return Math.acos(Math.min(1, cos)) - Math.asin(PLUTO_RADIUS_KM / a); // < 0: behind Pluto
  });
  const crossing = (i) => {
    const [ja, jb] = [aroundPluto[i][0], aroundPluto[i + 1][0]];
    return Number((ja + (margin[i] / (margin[i] - margin[i + 1])) * (jb - ja)).toFixed(6));
  };
  const start = margin.findIndex((m, i) => i + 1 < margin.length && m >= 0 && margin[i + 1] < 0);
  const end = margin.findIndex((m, i) => i > start && i + 1 < margin.length && m < 0 && margin[i + 1] >= 0);
  if (start < 0 || end < 0) throw new Error('Pluto never hid it in that window');
  return { start: crossing(start), end: crossing(end) };
}

const tracks = {};
for (const [name, spans] of Object.entries(SPANS)) tracks[name] = await track(CENTERS[name], spans);

const events = {
  launch: tracks.sun[0],
  jupiter: closestApproach(tracks.jupiter),
  pluto: closestApproach(tracks.pluto),
  charon: closestApproach(await track(CENTERS.charon, [['2015-07-14 11:30', '2015-07-14 12:40', '1 m']])),
  arrokoth: closestApproach(await track(CENTERS.arrokoth, [['2019-01-01 05:00', '2019-01-01 06:00', '1 m']])),
};
const WINDOW = ['2015-07-14 12:00', '2015-07-14 14:00', '1 m'];
const fromPluto = await vectors(CENTERS.pluto, ...WINDOW);
events.sunHidden = hiddenByPluto(fromPluto, await vectors(CENTERS.sun, ...WINDOW));
events.earthHidden = hiddenByPluto(fromPluto, await vectors(CENTERS.earth, ...WINDOW));

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: `NASA/JPL Horizons (ssd.jpl.nasa.gov), New Horizons spacecraft (${SPACECRAFT})`,
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (UTC), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
const count = Object.values(tracks).reduce((n, rows) => n + rows.length / 7, 0);
console.log(`${count} samples → data/new-horizons.json`);
console.log(events);
