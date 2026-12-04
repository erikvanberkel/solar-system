// Downloads MESSENGER's trajectory from JPL Horizons and packs it into
// data/messenger.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-messenger.mjs
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs
// (some 450,000 rows round Mercury, in fifty requests).
//
// Tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun for
// the flight there; one around Earth for the weeks after launch and one for
// the Earth flyby; one for each flyby of Venus and of Mercury; and one around
// Mercury for the four years in orbit. The app's planets are only
// approximately where the real ones were, so near one the path has to be
// anchored to it. Each track is fetched densely, then thinned to the samples
// needed to reproduce it. In orbit that is a sample or so an orbit: between
// its samples the app follows the orbit itself (see createTrack's arcMu).
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize, thinTrack } from '../src/astro/trajectory.js';
import { MERCURY_GM_KM3_S2 } from '../src/astro/messenger.js';
import { createHorizons, thinAround, pack, dips, isoDate, rows7, HOUR, MINUTE } from './lib/horizons.mjs';

const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'messenger.json');
const SUN = '500@10', EARTH = '500@399', VENUS = '500@299', MERCURY = '500@199';
const START = '2004-08-03 07:16'; // the first full minute Horizons covers, an hour after lift-off
const APPROACH = '2011-02-15'; // from here on the flight is followed around Mercury
const ORBIT = '2011-03-17'; // and from here every five minutes: it went into orbit the next day
const END = '2015-04-30 19:28'; // the minute (TDB) JPL's path reaches Mercury's surface
const MERCURY_RADIUS_KM = 2439.7;
const { dense, flyby } = createHorizons('-236');

const tracks = {};
const events = {};
/** How far from the body it goes round a flat track is at its row i (-1: its last). */
const distanceKm = (flat, i) => Math.hypot(flat.at(7 * i + 1), flat.at(7 * i + 2), flat.at(7 * i + 3));

console.log('Around the Sun:');
tracks.sun = thinAround(await dense(SUN, [
  [START, '2004-08-06', '1 h'],
  ['2004-08-06', '2008-01-01', '6 h'],
  ['2008-01-01', APPROACH, '6 h'],
  [APPROACH, ORBIT, '6 h'],
  [ORBIT, '2015-04-30', '5 d'], // by then the flight is followed around Mercury
  ['2015-04-30 19:27', END, '1 m'], // ending where the track around Mercury ends
]), 2e-6, 5, 3);
events.launch = tracks.sun[0];

console.log('Around Earth after launch, and at the flybys:');
tracks.earth = thinAround(await dense(EARTH, [
  [START, '2004-08-03 15:00', '2 m'],
  ['2004-08-03 15:00', '2004-08-06', '30 m'],
  ['2004-08-06', '2004-09-20', '6 h'],
]), 1e-4, 0.5, 3);

/** A flyby near aroundJd, as a track of its own reaching `days` either side: its closest approach. */
async function addFlyby(track, center, aroundJd, days) {
  const f = await flyby(center, aroundJd, days * 24);
  tracks[track] = thinAround(f.rows, 1e-4, 0.5, 3);
  console.log(`  ${track}: ${isoDate(f.jd)}, ${f.distanceKm} km from the centre at ${f.speedKmS} km/s; the track reaches ${Math.round(Math.min(distanceKm(f.rows, 0), distanceKm(f.rows, -1)) / 1e5) / 10} million km out`);
  return { jd: f.jd, distanceKm: f.distanceKm, speedKmS: f.speedKmS };
}
// Each track has to reach past where the app lets go of the planet (see ENCOUNTER_AT in src/astro/messenger.js).
events.earth = await addFlyby('earth2', EARTH, 2453585.3, 32); // 2 August 2005
events.venus = [
  await addFlyby('venus1', VENUS, 2454032.86, 6), // 24 October 2006
  await addFlyby('venus2', VENUS, 2454257.46, 6), // 5 June 2007
];
events.mercury = [
  await addFlyby('mercury1', MERCURY, 2454480.3, 6), // 14 January 2008
  await addFlyby('mercury2', MERCURY, 2454745.86, 6), // 6 October 2008
  await addFlyby('mercury3', MERCURY, 2455104.41, 8), // 29 September 2009
];

console.log('Around Mercury, every five minutes:');
const spans = [[APPROACH, ORBIT, '1 h']];
for (let from = ORBIT, y = 2011, m = 4; from !== END; m++) {
  if (m > 12) [y, m] = [y + 1, 1];
  const to = y === 2015 && m === 5 ? END : `${y}-${String(m).padStart(2, '0')}-01`;
  spans.push([from, to, '5 m']);
  from = to;
}
spans.push(['2015-04-30 19:00', END, '1 m']);
const mercuryDense = await dense(MERCURY, spans);
// Between two samples in orbit this follows the orbit, so it is good to a few metres even at the closest point.
const mercury = createTrack(mercuryDense, { arcMu: MERCURY_GM_KM3_S2 });
const rMercury = (jd) => Math.hypot(...mercury.at(jd));
events.periapses = dips(mercuryDense, 4 * MERCURY_RADIUS_KM).map((jd) => {
  const ca = minimize(rMercury, jd - 5 * MINUTE, jd + 5 * MINUTE);
  return { jd: Number(ca.toFixed(6)), distanceKm: Number(rMercury(ca).toFixed(1)) };
});
events.arrival = events.periapses[0]; // Mercury orbit insertion, 18 March 2011
events.end = Number(mercury.end.toFixed(6)); // as the tracks have it, rounded
// Rounded before it is thinned, so the samples kept reproduce the rest as the
// app will read them; and rounded finer than the other tracks: an orbit is
// followed on from a sample for hours, and a metre there is a kilometre later.
tracks.mercury = thinTrack(pack(mercuryDense, [7, 2, 7]), {
  tolerance: (p) => Math.max(1, 1e-4 * Math.hypot(p[0], p[1], p[2])),
  maxAngleDeg: 15,
  arcMu: MERCURY_GM_KM3_S2,
});

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), MESSENGER spacecraft (-236)',
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
}));
const samples = Object.values(tracks).reduce((n, rows) => n + rows.length / 7, 0);
console.log(`${Object.keys(tracks).length} tracks, ${samples} samples → data/messenger.json`);
console.log('Arrival', isoDate(events.arrival.jd), (events.arrival.distanceKm - MERCURY_RADIUS_KM).toFixed(1), 'km up');
const lowest = events.periapses.reduce((a, b) => (b.distanceKm < a.distanceKm ? b : a));
console.log(`${events.periapses.length} passes closest to Mercury, the lowest ${(lowest.distanceKm - MERCURY_RADIUS_KM).toFixed(1)} km up on ${isoDate(lowest.jd)}`);
console.log(`The orbit: ${tracks.mercury.length / 7} samples kept of ${mercuryDense.length / 7}`);
console.log('End', isoDate(events.end), (distanceKm(mercuryDense, -1) - MERCURY_RADIUS_KM).toFixed(2), 'km up');
// How far the kept samples stray from JPL's: by construction no more than the tolerance.
const kept = createTrack(tracks.mercury, { arcMu: MERCURY_GM_KM3_S2 });
let worst = 0;
for (const row of rows7(mercuryDense)) {
  if (row[0] < events.arrival.jd + HOUR) continue;
  const p = kept.at(row[0]);
  worst = Math.max(worst, Math.hypot(p[0] - row[1], p[1] - row[2], p[2] - row[3]));
}
console.log(`In orbit the kept samples follow JPL's path within ${worst.toFixed(2)} km`);
