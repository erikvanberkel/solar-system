// Downloads Parker Solar Probe's trajectory from JPL Horizons and packs it into
// data/parker.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-parker.mjs
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs.
//
// Tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun for
// the whole flight, one around Earth for the days after launch, and one around
// Venus for the days around each of the seven flybys (venus1 … venus7). The
// app's planets are only approximately where the real ones were, so close to a
// planet the path has to be anchored to that planet. Each track is fetched
// densely, then thinned to the samples needed to reproduce it.
import { createTrack, minimize } from '../src/astro/trajectory.js';
import { createHorizons, thinAround, dips, isoDate, writeTracks } from './lib/horizons.mjs';

const SUN = '500@10', EARTH = '500@399', VENUS = '500@299';
const START = '2018-08-12 08:18'; // the first full minute Horizons covers, 47 minutes after lift-off
const END = '2029-12-31 23:00'; // Horizons' planned trajectory runs to 1 January 2030
// The closest any spacecraft had been to the Sun before Parker: Helios 2, 42.73 million km
// above the surface (NASA), as a distance from the centre.
const HELIOS_2_RECORD_KM = 42.73e6 + 695700;
const { vectors, dense } = createHorizons('-96', { log: true });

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
const flybyDays = dips((await vectors(VENUS, START, END, '1 d')).flat(), 3e6);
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

await writeTracks('parker.json', {
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Parker Solar Probe (-96)',
  events,
  tracks,
});
for (const [name, rows] of Object.entries(tracks)) console.log(`${name}: ${rows.length / 7} samples`);
console.log(`→ data/parker.json`);
console.log('Venus flybys', flybys.map((f) => `${isoDate(f.jd)} ${f.distanceKm - 6052} km up`));
console.log('Perihelia', perihelia.map((p, i) => `#${i + 1} ${isoDate(p.jd)} ${(p.distanceKm / 695700).toFixed(2)} Rs ${p.speedKmS} km/s`));
console.log('Helios 2 record broken', isoDate(record));
