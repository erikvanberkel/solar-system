// Downloads Orion's trajectory on Artemis I from JPL Horizons and packs it into
// data/artemis1.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-artemis.mjs
//
// NASA's as-flown trajectory, from just after the trans-lunar injection burn
// to entry. Two tracks, km and km/s in the ecliptic J2000 frame, times in UT:
// one around Earth for the whole flight, and one around the Moon for the two
// weeks Orion spent near it. The app's Moon is only approximately where the
// real one was, so near it the path has to be anchored to it. Each track is
// fetched densely, then thinned to the samples needed to reproduce it.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize, thinTrack } from '../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'artemis1.json');
const ORION = '-1023';
const EARTH = '500@399', MOON = '500@301';
const START = '2022-11-16 08:46'; // the first full minute Horizons covers, after the trans-lunar injection burn
const END = '2022-12-11 17:19'; // the last minute Horizons covers, 220 km up, a minute before entry
const NEAR_MOON = ['2022-11-19 00:00', '2022-12-08 00:00'];

async function vectors(center, start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${ORION}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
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
async function dense(center, spans) {
  const byTime = new Map();
  for (const [start, stop, step] of spans) {
    for (const row of await vectors(center, start, stop, step)) byTime.set(row[0].toFixed(6), row);
    console.log(`  ${center}  ${start} → ${stop}  every ${step}`);
  }
  return [...byTime.values()].sort((a, b) => a[0] - b[0]).flat();
}

/** Rounds a track's numbers to what the app needs: 0.1 s, 10 m, 1 mm/s. */
const pack = (rows) => rows.map((x, i) => {
  const k = i % 7;
  return Number(x.toFixed(k === 0 ? 6 : k < 4 ? 2 : 6));
});
const thinAround = (rows, relative, floorKm, maxAngleDeg) => pack(thinTrack(rows, {
  tolerance: (p) => Math.max(floorKm, relative * Math.hypot(p[0], p[1], p[2])),
  maxAngleDeg,
}));
const isoDate = (jd) => new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 16).replace('T', ' ');

console.log('Around the Moon:');
const moonCoarse = createTrack(await dense(MOON, [[...NEAR_MOON, '10 m']]));
const rMoon = (jd) => Math.hypot(...moonCoarse.at(jd));
const passes = [];
for (let i = 1; i < moonCoarse.count - 1; i++) {
  const [a, b, c] = [moonCoarse.times[i - 1], moonCoarse.times[i], moonCoarse.times[i + 1]].map(rMoon);
  if (b < a && b <= c && b < 2e4) passes.push(moonCoarse.times[i]);
}
const moonDense = await dense(MOON, [
  [...NEAR_MOON, '10 m'],
  ...passes.map((jd) => [isoDate(jd - 0.25), isoDate(jd + 0.25), '1 m']),
]);
const moonTrack = createTrack(moonDense);
const flybys = passes.map((day) => {
  const dist = (jd) => Math.hypot(...moonTrack.at(jd));
  const jd = minimize(dist, day - 0.02, day + 0.02);
  return { jd: Number(jd.toFixed(6)), distanceKm: Number(dist(jd).toFixed(1)), speedKmS: Number(Math.hypot(...moonTrack.state(jd).v).toFixed(3)) };
});

console.log('Around Earth:');
const earthDense = await dense(EARTH, [
  [START, END, '10 m'],
  [START, '2022-11-16 16:00', '1 m'],
  ...passes.map((jd) => [isoDate(jd - 0.25), isoDate(jd + 0.25), '1 m']),
  ['2022-12-11 12:00', END, '1 m'],
]);
const earthTrack = createTrack(earthDense);
const rEarth = (jd) => Math.hypot(...earthTrack.at(jd));
let farthest = earthTrack.start;
for (const jd of earthTrack.times) if (rEarth(jd) > rEarth(farthest)) farthest = jd;
const farJd = minimize((jd) => -rEarth(jd), farthest - 0.05, farthest + 0.05);

const tracks = {
  earth: thinAround(earthDense, 2e-6, 0.05, 2),
  moon: thinAround(moonDense, 2e-6, 0.05, 2),
};
const events = {
  start: tracks.earth[0],
  end: tracks.earth[tracks.earth.length - 7],
  flybys,
  farthest: { jd: Number(farJd.toFixed(6)), distanceKm: Math.round(rEarth(farJd)) },
  endSpeedKmS: Number(Math.hypot(...earthTrack.state(earthTrack.end).v).toFixed(3)),
};

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Artemis I Orion (-1023), as flown',
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (UT), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
const n = (t) => t.length / 7;
console.log(`earth ${n(tracks.earth)} samples, moon ${n(tracks.moon)} → data/artemis1.json`);
console.log('Flybys', flybys.map((f) => `${isoDate(f.jd)} ${(f.distanceKm - 1737.4).toFixed(0)} km up`));
console.log('Farthest', isoDate(farJd), Math.round(rEarth(farJd)), 'km; entry speed', events.endSpeedKmS, 'km/s');
