// Downloads a Voyager's flown trajectory from JPL Horizons and packs it into
// data/voyager1.json or data/voyager2.json. Dev tool only: the app itself
// never touches the network.
// Usage: node scripts/fetch-voyager.mjs [1|2]   (Voyager 1 if left out)
//
// All tracks are km and km/s in the ecliptic J2000 frame: one around the Sun
// for the whole flight, and one around Earth and each planet visited for the
// weeks near it. The app's planets are only approximately where the real ones
// were, so close to a planet the path has to be anchored to that planet.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize } from '../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const LIGHT_DAY_KM = 299792.458 * 86400;
const CENTERS = { sun: '500@10', earth: '500@399', jupiter: '500@599', saturn: '500@699', uranus: '500@799', neptune: '500@899' };

// Per spacecraft: its Horizons id, and for each track the time spans to fetch
// and their steps. A launch time is the first full minute Horizons covers, an
// hour after lift-off. A planet's track runs until the spacecraft is well past the
// 30 million km within which the flight leans on it (see src/astro/voyager.js).
const LAUNCH_1 = '1977-09-05 14:00';
const LAUNCH_2 = '1977-08-20 15:33';
const CRAFT = {
  1: {
    id: '-31',
    name: 'Voyager 1',
    lightDay: ['2026-06-01', '2027-06-01'], // when to look for its first light-day from Earth
    spans: {
      sun: [
        [LAUNCH_1, '1977-09-08 14:00', '1 h'],
        ['1977-09-08 14:00', '1979-01-20', '2 d'],
        ['1979-01-20', '1979-04-20', '6 h'],
        ['1979-04-20', '1980-10-01', '2 d'],
        ['1980-10-01', '1980-12-25', '6 h'],
        ['1980-12-25', '1990-01-01', '10 d'],
        ['1990-01-01', '2030-01-01', '30 d'],
      ],
      earth: [
        [LAUNCH_1, '1977-09-05 20:00', '2 m'],
        ['1977-09-05 20:00', '1977-09-08 14:00', '30 m'],
        ['1977-09-08 14:00', '1977-09-25', '6 h'],
      ],
      jupiter: [
        ['1979-01-20', '1979-04-20', '6 h'],
        ['1979-02-28', '1979-03-10', '1 h'],
        ['1979-03-04 12:00', '1979-03-06 12:00', '10 m'],
      ],
      saturn: [
        ['1980-10-01', '1980-12-25', '6 h'],
        ['1980-11-07', '1980-11-18', '1 h'],
        ['1980-11-12', '1980-11-14', '10 m'],
      ],
    },
  },
  2: {
    id: '-32',
    name: 'Voyager 2',
    spans: {
      sun: [
        [LAUNCH_2, '1977-08-23 15:33', '1 h'],
        ['1977-08-23 15:33', '1979-05-01', '2 d'],
        ['1979-05-01', '1979-09-15', '6 h'],
        ['1979-09-15', '1981-07-10', '2 d'],
        ['1981-07-10', '1981-10-10', '6 h'],
        ['1981-10-10', '1985-12-10', '10 d'],
        ['1985-12-10', '1986-03-10', '6 h'],
        ['1986-03-10', '1989-07-10', '10 d'],
        ['1989-07-10', '1989-10-10', '6 h'],
        ['1989-10-10', '1990-01-01', '10 d'],
        ['1990-01-01', '2030-01-01', '30 d'],
        // Round each closest approach the speed changes within the hour (the
        // times match the planets' tracks, so the drawn path gains no points).
        ['1979-07-09', '1979-07-11', '1 h'],
        ['1981-08-25', '1981-08-27', '1 h'],
        ['1981-08-25 18:00', '1981-08-26 12:00', '10 m'],
        ['1986-01-24', '1986-01-26', '1 h'],
        ['1986-01-24 09:00', '1986-01-25 03:00', '10 m'],
        ['1989-08-24', '1989-08-26', '1 h'],
        ['1989-08-24 19:00', '1989-08-25 13:00', '10 m'],
        ['1989-08-25 01:00', '1989-08-25 07:00', '2 m'],
      ],
      earth: [
        [LAUNCH_2, '1977-08-20 21:33', '2 m'],
        ['1977-08-20 21:33', '1977-08-23 15:33', '30 m'],
        ['1977-08-23 15:33', '1977-09-09', '6 h'],
      ],
      jupiter: [
        ['1979-05-01', '1979-09-15', '6 h'],
        ['1979-07-04', '1979-07-15', '1 h'],
        ['1979-07-09', '1979-07-11', '10 m'],
      ],
      saturn: [
        ['1981-07-10', '1981-10-10', '6 h'],
        ['1981-08-21', '1981-09-01', '1 h'],
        ['1981-08-25', '1981-08-27', '10 m'],
      ],
      uranus: [
        ['1985-12-10', '1986-03-10', '6 h'],
        ['1986-01-19', '1986-01-30', '1 h'],
        ['1986-01-24', '1986-01-26', '10 m'],
      ],
      // The closest pass of the flight, 4,950 km above the clouds: finer still for those hours.
      neptune: [
        ['1989-07-10', '1989-10-10', '6 h'],
        ['1989-08-20', '1989-08-31', '1 h'],
        ['1989-08-24', '1989-08-26', '10 m'],
        ['1989-08-25 01:00', '1989-08-25 07:00', '2 m'],
      ],
    },
  },
};

const which = process.argv[2] ?? '1';
const craft = CRAFT[which];
if (!craft) throw new Error(`Usage: node scripts/fetch-voyager.mjs [${Object.keys(CRAFT).join('|')}]`);
const FILE = `voyager${which}.json`;
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', FILE);

async function vectors(center, start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${craft.id}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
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

const tracks = {};
for (const [name, spans] of Object.entries(craft.spans)) tracks[name] = await track(CENTERS[name], spans);

const closestApproach = (rows) => {
  const t = createTrack(rows);
  const dist = (jd) => Math.hypot(...t.at(jd));
  let best = t.start;
  for (const jd of t.times) if (dist(jd) < dist(best)) best = jd;
  const jd = minimize(dist, best - 0.02, best + 0.02);
  return { jd: Number(jd.toFixed(6)), distanceKm: Math.round(dist(jd)) };
};

const events = { launch: tracks.sun[0] };
for (const name of Object.keys(tracks)) if (name !== 'sun' && name !== 'earth') events[name] = closestApproach(tracks[name]);

// The moment the spacecraft's distance from Earth first reaches one light-day.
if (craft.lightDay) {
  const geocentric = await vectors(CENTERS.earth, ...craft.lightDay, '6 h');
  const far = geocentric.findIndex((r) => Math.hypot(r[1], r[2], r[3]) >= LIGHT_DAY_KM);
  events.lightDay = null;
  if (far > 0) {
    const [a, b] = [geocentric[far - 1], geocentric[far]];
    const [da, db] = [a, b].map((r) => Math.hypot(r[1], r[2], r[3]));
    events.lightDay = Number((a[0] + ((LIGHT_DAY_KM - da) / (db - da)) * (b[0] - a[0])).toFixed(4));
  }
}

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: `NASA/JPL Horizons (ssd.jpl.nasa.gov), ${craft.name} spacecraft (${craft.id})`,
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
const count = Object.values(tracks).reduce((n, rows) => n + rows.length / 7, 0);
console.log(`${count} samples → data/${FILE}`);
console.log(events);
