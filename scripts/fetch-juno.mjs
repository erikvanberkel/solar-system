// Downloads Juno's trajectory from JPL Horizons and packs it into
// data/juno.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-juno.mjs
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs.
//
// Tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun for
// the flight there; one around Earth for the weeks after launch and one for
// the Earth flyby; one around Jupiter for the years in orbit; and one around
// Ganymede, Europa or Io for each close flyby. The app's planets and moons are
// only approximately where the real ones were, so near one the path has to be
// anchored to it. Each track is fetched densely, then thinned to the samples
// needed to reproduce it. Horizons has the path as flown up to a few weeks
// before it is fetched, and JPL's plan after that.
import { createTrack, minimize } from '../src/astro/trajectory.js';
import { createHorizons, thinAround, closest, dips, isoDate, writeTracks, HOUR, MINUTE } from './lib/horizons.mjs';

const SUN = '500@10', EARTH = '500@399', JUPITER = '500@599';
const MOON_CENTRES = [['io', '500@501'], ['europa', '500@502'], ['ganymede', '500@503'], ['callisto', '500@504']];
const START = '2011-08-05 17:20'; // the first full minute Horizons covers, at separation from the Centaur, 55 minutes after lift-off
const END = '2028-09-01'; // JPL's planned path runs to here
const ARRIVAL = '2016-01-01'; // from here on the flight is followed around Jupiter
const JUPITER_RADIUS_KM = 71492;
const FLYBY_LIMIT_KM = 1e4; // a moon pass closer than this is a flyby with a track of its own
const { horizons, dense, closestNear } = createHorizons('-61');

/** A flyby's track around its closest approach `ca`, densest at it. */
async function flyby(center, ca, { hours, fineMinutes = 60 }) {
  const rows = await dense(center, [
    [isoDate(ca - hours * HOUR), isoDate(ca + hours * HOUR), hours > 30 ? '1 h' : '10 m'],
    [isoDate(ca - Math.min(hours, 6) * HOUR), isoDate(ca + Math.min(hours, 6) * HOUR), '5 m'],
    [isoDate(ca - fineMinutes * MINUTE), isoDate(ca + fineMinutes * MINUTE), '1 m'],
  ]);
  return { rows, ...closest(rows) };
}

/** When the path as flown ends and JPL's plan begins: the header says "The trajectory after 2026-Nov-23 is a planning prediction." */
async function flownUntil() {
  const PLANNED = /trajectory after (\d{4}-[A-Za-z]{3}-\d{2}) is a planning prediction/;
  const date = (await horizons({ OBJ_DATA: 'YES', MAKE_EPHEM: 'NO' }, (t) => PLANNED.test(t))).match(PLANNED)?.[1];
  if (!date) throw new Error('Horizons no longer says where the planned path begins');
  return Date.parse(`${date} UTC`) / 86400000 + 2440587.5;
}

const tracks = {};
const events = {};
events.flownUntil = await flownUntil();

console.log('Around the Sun, on the way to Jupiter:');
const sunDense = await dense(SUN, [
  [START, '2011-08-08', '1 h'],
  ['2011-08-08', ARRIVAL, '1 d'],
  ['2012-08-25', '2012-09-20', '6 h'], // the two deep-space burns
  ['2013-10-04', '2013-10-15', '1 h'],
  [ARRIVAL, '2016-08-01', '1 d'],
  ['2016-08-01', END, '30 d'], // by then the flight is followed around Jupiter
  ['2028-08-31', END, '1 d'], // ending where the track around Jupiter ends
]);
tracks.sun = thinAround(sunDense, 2e-6, 5, 3);
events.launch = tracks.sun[0];

console.log('Around Earth after launch, and at the Earth flyby:');
tracks.earth = thinAround(await dense(EARTH, [
  [START, '2011-08-06 01:00', '2 m'],
  ['2011-08-06 01:00', '2011-08-08', '30 m'],
  ['2011-08-08', '2011-09-15', '6 h'],
]), 1e-4, 0.5, 3);
const earthCa = await closestNear(EARTH, 2456575.306); // 9 October 2013
const earthFlyby = await flyby(EARTH, earthCa.jd, { hours: 14 * 24 }); // out past the blend, 8 million km
tracks.earth2 = thinAround(earthFlyby.rows, 1e-4, 0.5, 3);
events.earth = { jd: earthFlyby.jd, distanceKm: earthFlyby.distanceKm };

console.log('Around Jupiter, hourly:');
const years = [];
for (let y = 2016; y <= 2028; y++) years.push([y === 2016 ? ARRIVAL : `${y}-01-01`, y === 2028 ? END : `${y + 1}-01-01`, '1 h']);
const jupiterHourly = await dense(JUPITER, years);
// Each pass closest to Jupiter, sampled finer.
const perijoves = dips(jupiterHourly, 40 * JUPITER_RADIUS_KM).filter((jd) => jd > 2457570); // from orbit insertion, 5 July 2016
console.log(`  ${perijoves.length} passes closest to Jupiter`);
const fineSpans = [];
for (const jd of perijoves) {
  fineSpans.push([isoDate(jd - 8 * HOUR), isoDate(jd + 8 * HOUR), '5 m']);
  fineSpans.push([isoDate(jd - 1.5 * HOUR), isoDate(jd + 1.5 * HOUR), '1 m']);
}
const jupiterDense = await dense(JUPITER, [...years, ...fineSpans]);
// Coarser than the other tracks: the app draws the loops with extra points between samples.
tracks.jupiter = thinAround(jupiterDense, 1e-4, 1, 15);
const jupiterTrack = createTrack(jupiterDense);
const rJupiter = (jd) => Math.hypot(...jupiterTrack.at(jd));
events.perijoves = perijoves.map((jd) => {
  const ca = minimize(rJupiter, jd - 2 * HOUR, jd + 2 * HOUR);
  return { jd: Number(ca.toFixed(6)), distanceKm: Math.round(rJupiter(ca)), speedKmS: Number(Math.hypot(...jupiterTrack.state(ca).v).toFixed(2)) };
});
events.arrival = events.perijoves[0]; // Jupiter orbit insertion, 5 July 2016
events.end = jupiterTrack.end;

// The close flybys of the big moons. Juno passes them fast, so an hourly dip
// can lie tens of thousands of km from the closest approach: every dip within
// a few hundred thousand km is looked at minute by minute.
for (const [moon, center] of MOON_CENTRES) {
  console.log(`${moon} flybys:`);
  const hourly = await dense(center, years);
  const list = [];
  for (const jd of dips(hourly, 2e5)) {
    const ca = await closestNear(center, jd);
    if (ca.distanceKm > FLYBY_LIMIT_KM) continue;
    const f = await flyby(center, ca.jd, { hours: 8 });
    tracks[`${moon}${list.length + 1}`] = thinAround(f.rows, 3e-4, 0.3, 10);
    list.push({ jd: f.jd, distanceKm: f.distanceKm, speedKmS: Number(Math.hypot(...createTrack(f.rows).state(f.jd).v).toFixed(2)) });
  }
  events[moon] = list;
  console.log(`  ${list.length} within ${FLYBY_LIMIT_KM} km`);
}

const samples = await writeTracks('juno.json', {
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Juno spacecraft (-61): as flown up to a few weeks before it was fetched, JPL\'s plan after',
  events,
  tracks,
});
console.log(`${Object.keys(tracks).length} tracks, ${samples} samples → data/juno.json`);
console.log('Earth', isoDate(events.earth.jd), events.earth.distanceKm, 'km from the centre');
console.log('Arrival', isoDate(events.arrival.jd), events.arrival.distanceKm, 'km from the centre');
console.log('Closest pass', Math.min(...events.perijoves.map((p) => p.distanceKm)), 'km from the centre (later passes are over the flattened north)');
for (const [moon] of MOON_CENTRES) console.log(moon, events[moon].map((f) => `${isoDate(f.jd)} ${f.distanceKm} km`));
