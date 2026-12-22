// Downloads Cassini's trajectory from JPL Horizons and packs it into
// data/cassini.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-cassini.mjs
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs.
//
// Tracks, all km and km/s in the ecliptic J2000 frame: one around the Sun for
// the flight there; one around Earth for the weeks after launch and one for
// the Earth flyby; one around Venus for each of the two Venus flybys; one
// around Jupiter; one around Saturn for the thirteen years in orbit; and one
// around Titan or Enceladus for each close flyby of either. The app's planets
// and moons are only approximately where the real ones were, so near one the
// path has to be anchored to it. Each track is fetched densely, then thinned
// to the samples needed to reproduce it.
import { createTrack, minimize } from '../src/astro/trajectory.js';
import { createHorizons, thinAround, closest, dips, isoDate, writeTracks, HOUR, MINUTE } from './lib/horizons.mjs';

const SUN = '500@10', EARTH = '500@399', VENUS = '500@299', JUPITER = '500@599', SATURN = '500@699', TITAN = '500@606', ENCELADUS = '500@602';
const START = '1997-10-15 09:28'; // the first full minute Horizons covers, 45 minutes after lift-off
// Loss of signal: the spacecraft was in Saturn's atmosphere, turning away from Earth (10:32 UTC).
const END = '2017-09-15 10:32';
const ARRIVAL = '2004-01-01'; // from here on the flight is followed around Saturn
const SATURN_RADIUS_KM = 60268;
const { dense } = createHorizons('-82');

/** A flyby's track: around the closest approach, densest at it. */
async function flyby(center, aroundJd, { hours, fineMinutes = 60 }) {
  const coarse = await dense(center, [[isoDate(aroundJd - 1.5 * HOUR), isoDate(aroundJd + 1.5 * HOUR), '1 m']]);
  const ca = closest(coarse).jd;
  const rows = await dense(center, [
    [isoDate(ca - hours * HOUR), isoDate(ca + hours * HOUR), hours > 30 ? '1 h' : '10 m'],
    [isoDate(ca - Math.min(hours, 6) * HOUR), isoDate(ca + Math.min(hours, 6) * HOUR), '5 m'],
    [isoDate(ca - fineMinutes * MINUTE), isoDate(ca + fineMinutes * MINUTE), '1 m'],
  ]);
  return { rows, ...closest(rows) };
}

const tracks = {};
const events = {};

console.log('Around the Sun, on the way to Saturn:');
const sunDense = await dense(SUN, [
  [START, '1997-10-18', '1 h'],
  ['1997-10-18', ARRIVAL, '1 d'],
  ['1998-04-20', '1998-05-02', '1 h'],
  ['1999-06-19', '1999-06-30', '1 h'],
  ['1999-08-13', '1999-08-23', '1 h'],
  [ARRIVAL, '2004-08-01', '1 d'],
  ['2004-08-01', END, '30 d'], // by then the flight is followed around Saturn
]);
tracks.sun = thinAround(sunDense, 2e-6, 5, 3);
events.launch = tracks.sun[0];

console.log('Around Earth after launch, and at the Earth flyby:');
tracks.earth = thinAround(await dense(EARTH, [
  [START, '1997-10-15 16:00', '2 m'],
  ['1997-10-15 16:00', '1997-10-18', '30 m'],
  ['1997-10-18', '1997-11-25', '6 h'],
]), 1e-4, 0.5, 3);
const earthFlyby = await flyby(EARTH, 2451408.645, { hours: 8 * 24 }); // 18 August 1999
tracks.earth2 = thinAround(earthFlyby.rows, 1e-4, 0.5, 3);
events.earth = { jd: earthFlyby.jd, distanceKm: earthFlyby.distanceKm };

console.log('Venus flybys:');
events.venus = [];
for (const [k, jd] of [[1, 2450930.07], [2, 2451354.36]]) { // 26 April 1998, 24 June 1999
  const f = await flyby(VENUS, jd, { hours: 6 * 24 });
  tracks[`venus${k}`] = thinAround(f.rows, 1e-4, 0.5, 3);
  events.venus.push({ jd: f.jd, distanceKm: f.distanceKm });
}

console.log('Jupiter flyby:');
const jupiterDense = await dense(JUPITER, [['2000-10-01', '2001-04-01', '6 h'], ['2000-12-28', '2001-01-02', '1 h']]);
tracks.jupiter = thinAround(jupiterDense, 1e-5, 5, 3);
const jupiterCa = closest(jupiterDense);
events.jupiter = { jd: jupiterCa.jd, distanceKm: jupiterCa.distanceKm };

console.log('Around Saturn, hourly:');
const years = [];
for (let y = 2004; y <= 2017; y++) years.push([y === 2004 ? ARRIVAL : `${y}-01-01`, y === 2017 ? END : `${y + 1}-01-01`, '1 h']);
const saturnHourly = await dense(SATURN, years);
// Each pass closest to Saturn, sampled finer: every minute for the dives inside the rings' edge.
const periapses = dips(saturnHourly, 40 * SATURN_RADIUS_KM).filter((jd) => jd > 2453180);
console.log(`  ${periapses.length} passes closest to Saturn`);
const fineSpans = [];
for (const jd of periapses) {
  fineSpans.push([isoDate(jd - 8 * HOUR), isoDate(jd + 8 * HOUR), '5 m']);
  fineSpans.push([isoDate(jd - 1.5 * HOUR), isoDate(jd + 1.5 * HOUR), '1 m']);
}
fineSpans.push([isoDate(2458011.9), END, '1 m']); // the final plunge
const saturnDense = await dense(SATURN, [...years, ...fineSpans]);
// Coarser than the other tracks: the app draws the loops with extra points between samples.
tracks.saturn = thinAround(saturnDense, 1e-4, 1, 15);
const saturnTrack = createTrack(saturnDense);
const rSaturn = (jd) => Math.hypot(...saturnTrack.at(jd));
events.periapses = periapses.map((jd) => {
  const ca = minimize(rSaturn, jd - 2 * HOUR, jd + 2 * HOUR);
  return { jd: Number(ca.toFixed(6)), distanceKm: Math.round(rSaturn(ca)) };
});
events.arrival = events.periapses[0]; // Saturn orbit insertion, 1 July 2004
events.end = saturnTrack.end;
events.endSpeedKmS = Number(Math.hypot(...saturnTrack.state(saturnTrack.end - 1e-6).v).toFixed(2)); // relative to Saturn

// The close flybys: 127 of Titan and 23 of Enceladus, as NASA counts them.
for (const [moon, center, limitKm, hours] of [['titan', TITAN, 1e5, 14], ['enceladus', ENCELADUS, 1e4, 4]]) {
  console.log(`${moon} flybys:`);
  const hourly = await dense(center, years.map(([a, b]) => [a < '2004-06-01' ? '2004-06-01' : a, b, '1 h']));
  const candidates = dips(hourly, 3 * limitKm);
  const list = [];
  for (const jd of candidates) {
    const f = await flyby(center, jd, { hours });
    if (f.distanceKm > limitKm) continue;
    tracks[`${moon}${list.length + 1}`] = thinAround(f.rows, 3e-4, 0.3, 10);
    list.push({ jd: f.jd, distanceKm: f.distanceKm });
  }
  events[moon] = list;
  console.log(`  ${list.length} within ${limitKm} km`);
}

const samples = await writeTracks('cassini.json', {
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Cassini spacecraft (-82)',
  events,
  tracks,
});
console.log(`${Object.keys(tracks).length} tracks, ${samples} samples → data/cassini.json`);
console.log('Venus', events.venus.map((f) => `${isoDate(f.jd)} ${f.distanceKm - 6052} km up`));
console.log('Earth', isoDate(events.earth.jd), events.earth.distanceKm - 6378, 'km up');
console.log('Jupiter', isoDate(events.jupiter.jd), events.jupiter.distanceKm, 'km');
console.log('Arrival', isoDate(events.arrival.jd), (events.arrival.distanceKm / SATURN_RADIUS_KM).toFixed(3), 'Saturn radii');
console.log('Closest pass', Math.min(...events.periapses.map((p) => p.distanceKm)) - SATURN_RADIUS_KM, 'km above the cloud tops');
