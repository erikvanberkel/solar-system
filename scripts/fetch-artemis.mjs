// Downloads Orion's trajectory on Artemis I from JPL Horizons and packs it into
// data/artemis1.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-artemis.mjs
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs.
//
// NASA's as-flown trajectory, from just after the trans-lunar injection burn
// to entry. Two tracks, km and km/s in the ecliptic J2000 frame, times in UT:
// one around Earth for the whole flight, and one around the Moon for the two
// weeks Orion spent near it. The app's Moon is only approximately where the
// real one was, so near it the path has to be anchored to it. Each track is
// fetched densely, then thinned to the samples needed to reproduce it.
import { createTrack, minimize } from '../src/astro/trajectory.js';
import { createHorizons, thinAround, dips, isoDate, writeTracks } from './lib/horizons.mjs';

const EARTH = '500@399', MOON = '500@301';
const START = '2022-11-16 08:46'; // the first full minute Horizons covers, after the trans-lunar injection burn
const END = '2022-12-11 17:19'; // the last minute Horizons covers, 220 km up, a minute before entry
const NEAR_MOON = ['2022-11-19 00:00', '2022-12-08 00:00'];
const DIGITS = [6, 2, 6]; // 0.1 s, 10 m, 1 mm/s
const { dense } = createHorizons('-1023', { timeType: 'UT', log: true });

console.log('Around the Moon:');
const passes = dips(await dense(MOON, [[...NEAR_MOON, '10 m']]), 2e4);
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
  earth: thinAround(earthDense, 2e-6, 0.05, 2, DIGITS),
  moon: thinAround(moonDense, 2e-6, 0.05, 2, DIGITS),
};
const events = {
  start: tracks.earth[0],
  end: tracks.earth[tracks.earth.length - 7],
  flybys,
  farthest: { jd: Number(farJd.toFixed(6)), distanceKm: Math.round(rEarth(farJd)) },
  endSpeedKmS: Number(Math.hypot(...earthTrack.state(earthTrack.end).v).toFixed(3)),
};

await writeTracks('artemis1.json', {
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), Artemis I Orion (-1023), as flown',
  frame: 'ecliptic J2000; rows of [JD (UT), x, y, z (km), vx, vy, vz (km/s)]',
  events,
  tracks,
});
const n = (t) => t.length / 7;
console.log(`earth ${n(tracks.earth)} samples, moon ${n(tracks.moon)} → data/artemis1.json`);
console.log('Flybys', flybys.map((f) => `${isoDate(f.jd)} ${(f.distanceKm - 1737.4).toFixed(0)} km up`));
console.log('Farthest', isoDate(farJd), Math.round(rEarth(farJd)), 'km; entry speed', events.endSpeedKmS, 'km/s');
