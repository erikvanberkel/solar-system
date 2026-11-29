// Downloads Parker Solar Probe's trajectory from JPL Horizons and packs it into
// data/parker.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-parker.mjs
//
// Tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun for
// the whole flight, one around Earth for the days after launch, and one around
// Venus for the days around each of the seven flybys (venus1 … venus7). The
// app's planets are only approximately where the real ones were, so close to a
// planet the path has to be anchored to that planet. Each track is fetched
// densely, then thinned to the samples needed to reproduce it.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize, thinTrack } from '../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'parker.json');
const PARKER = '-96';
const SUN = '500@10', EARTH = '500@399', VENUS = '500@299';
const START = '2018-08-12 08:18'; // the first full minute Horizons covers, 47 minutes after lift-off
const END = '2029-12-31 23:00'; // Horizons' planned trajectory runs to 1 January 2030
// The closest any spacecraft had been to the Sun before Parker: Helios 2, 42.73 million km
// above the surface (NASA), as a distance from the centre.
const HELIOS_2_RECORD_KM = 42.73e6 + 695700;

async function vectors(center, start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${PARKER}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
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
async function dense(center, spans) {
  const byTime = new Map();
  for (const [start, stop, step] of spans) {
    for (const row of await vectors(center, start, stop, step)) byTime.set(row[0].toFixed(6), row);
    console.log(`  ${center}  ${start} → ${stop}  every ${step}`);
  }
  return [...byTime.values()].sort((a, b) => a[0] - b[0]).flat();
}

/** Rounds a track's numbers to what the app needs: 0.1 s, 100 m, 1 mm/s. */
const pack = (rows) => rows.map((x, i) => {
  const k = i % 7;
  return Number(x.toFixed(k === 0 ? 6 : k < 4 ? 1 : 6));
});

const isoDate = (jd) => new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 16).replace('T', ' ');
const years = [];
for (let y = 2018; y <= 2029; y++) years.push([y === 2018 ? START : `${y}-01-01`, y === 2029 ? END : `${y + 1}-01-01`, '1 h']);

console.log('Around the Sun, hourly:');
const sunDense = await dense(SUN, years);
const sun = createTrack(sunDense);
const rSun = (jd) => Math.hypot(...sun.at(jd));

// Perihelia: each dip in the distance from the Sun, timed to the second.
const perihelia = [];
for (let i = 1; i < sun.count - 1; i++) {
  const [a, b, c] = [sun.times[i - 1], sun.times[i], sun.times[i + 1]].map(rSun);
  if (b < a && b <= c) {
    const jd = minimize(rSun, sun.times[i - 1], sun.times[i + 1]);
    perihelia.push({ jd: Number(jd.toFixed(6)), distanceKm: Math.round(rSun(jd)), speedKmS: Number(Math.hypot(...sun.state(jd).v).toFixed(2)) });
  }
}

// The moment Parker first came closer to the Sun than Helios 2 had.
const closer = sun.times.findIndex((jd) => rSun(jd) < HELIOS_2_RECORD_KM);
const record = minimize((jd) => Math.abs(rSun(jd) - HELIOS_2_RECORD_KM), sun.times[closer - 1], sun.times[closer]);

console.log('Venus flybys:');
const venusDaily = await vectors(VENUS, START, END, '1 d');
const flybyDays = [];
for (let i = 1; i < venusDaily.length - 1; i++) {
  const r = (k) => Math.hypot(venusDaily[k][1], venusDaily[k][2], venusDaily[k][3]);
  if (r(i) < r(i - 1) && r(i) <= r(i + 1) && r(i) < 3e6) flybyDays.push(venusDaily[i][0]);
}
const venus = [];
for (const day of flybyDays) {
  const near = createTrack(await dense(VENUS, [[isoDate(day - 1), isoDate(day + 1), '5 m']]));
  const ca = minimize((jd) => Math.hypot(...near.at(jd)), near.start, near.end);
  // A gravity assist passes within a few thousand km; the distant passes after the last one are not flybys.
  if (Math.hypot(...near.at(ca)) > 1e5) continue;
  // Hourly for four days either side, every 5 minutes for a day, every minute for an hour.
  venus.push(await dense(VENUS, [
    [isoDate(day - 4), isoDate(day + 4), '1 h'],
    [isoDate(ca - 1), isoDate(ca + 1), '5 m'],
    [isoDate(ca - 1 / 24), isoDate(ca + 1 / 24), '1 m'],
  ]));
}

console.log('Around Earth after launch:');
const earthDense = await dense(EARTH, [
  [START, '2018-08-12 14:00', '1 m'],
  ['2018-08-12 14:00', '2018-08-15 08:00', '10 m'],
  ['2018-08-15 08:00', '2018-08-22 08:00', '1 h'],
]);

const flybys = venus.map((rows) => {
  const t = createTrack(rows);
  const dist = (jd) => Math.hypot(...t.at(jd));
  const jd = minimize(dist, t.start, t.end);
  return { jd: Number(jd.toFixed(6)), distanceKm: Math.round(dist(jd)) };
});

const thinAround = (rows, relative, floorKm, maxAngleDeg) => pack(thinTrack(rows, {
  tolerance: (p) => Math.max(floorKm, relative * Math.hypot(p[0], p[1], p[2])),
  maxAngleDeg,
}));
const tracks = {
  sun: thinAround(sunDense, 2e-6, 5, 3),
  earth: thinAround(earthDense, 1e-4, 0.5, 3),
};
venus.forEach((rows, k) => { tracks[`venus${k + 1}`] = thinAround(rows, 1e-4, 0.5, 3); });

const events = {
  launch: tracks.sun[0],
  recordBroken: Number(record.toFixed(6)),
  venus: flybys,
  perihelia,
};

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Parker Solar Probe (-96)',
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
for (const [name, rows] of Object.entries(tracks)) console.log(`${name}: ${rows.length / 7} samples`);
console.log(`→ data/parker.json`);
console.log('Venus flybys', flybys.map((f) => `${isoDate(f.jd)} ${f.distanceKm - 6052} km up`));
console.log('Perihelia', perihelia.map((p, i) => `#${i + 1} ${isoDate(p.jd)} ${(p.distanceKm / 695700).toFixed(2)} Rs ${p.speedKmS} km/s`));
console.log('Helios 2 record broken', isoDate(record));
