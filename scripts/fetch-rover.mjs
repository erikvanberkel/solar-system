// Downloads a Mars rover's flight to Mars from JPL Horizons, and its drives
// from NASA's MMGIS, and packs both into data/<rover>.json. Dev tool only: the
// app itself never touches the network.
// Usage: node scripts/fetch-rover.mjs curiosity|perseverance
// Set HORIZONS_CACHE to a folder to keep Horizons' and MMGIS' answers between runs.
//
// Flight, all km and km/s in the ecliptic J2000 frame: one track around the
// Sun for the cruise, one around Earth for the weeks after launch, and one
// around Mars from a month before entry to the landing, a row a second through
// the last minutes of entry, descent and landing. The app's planets are only
// approximately where the real ones were, so near one the path has to be
// anchored to it. Each track is fetched densely, then thinned.
// Times are Julian dates as Horizons has them (TDB), as in every other data
// file, and so are the events. The 69 s from UTC are below anything visible.
//   entry    the first time the distance from Mars' centre drops below 3522.2 km
//            (the entry interface, 125 km up);
//   landing  the time the track stops descending, as Horizons has the rover on
//            the ground from then on.
// The site is the first waypoint's place, the rover's localisation after
// landing, planetocentric latitude and east longitude.
//
// Drives: the waypoints are the rover's localisations after each drive, with
// the odometer, elevation and heading at them, and the route between them is
// the traverse as MMGIS has it, thinned (Douglas-Peucker, in metres on the
// ground) to within 0.5 m. Distances along it are on a sphere of Mars' mean
// radius. A waypoint's alongM is its place on the route; it never decreases.
// A synthetic landing waypoint (sol 0) comes first. Rows are
//   [sol, start JD, end JD, alongM, odometer m, elevation m, heading deg],
// the JDs in UTC, as the app's clock is, for the app to find the rover at.
// Perseverance's drives have spacecraft clock times, seconds since J2000 (TT);
// Curiosity's data has none, so its drives take the early afternoon, 12:00 to
// 15:00 local time, of their sol, shared if there are several that sol.
// MMGIS has errors: odometers read 0, and NASA's mid-drive localisations
// (Perseverance) repeat the start of drives they are part of. The odometer
// never goes back here, and the mid-drive ones are left out.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { thinTrack } from '../src/astro/trajectory.js';
import { jdOfSol } from '../src/astro/marsTime.js';
import { createHorizons, pack, isoDate } from './lib/horizons.mjs';

const SUN = '500@10', EARTH = '500@399', MARS = '500@499';
const MARS_RADIUS_KM = 3396.19; // the sphere distances along the route are measured on
const ENTRY_RADIUS_KM = 3522.2; // Mars' radius and 125 km
const TT_MINUS_UTC_DAYS = 69.184 / 86400; // there has been no leap second since 2017
const MMGIS = 'https://mars.nasa.gov/mmgis-maps';

const ROVERS = {
  curiosity: {
    name: 'Curiosity', horizons: '-76', mmgis: 'MSL',
    start: '2011-11-26 15:53', // the first full minute Horizons has, 51 minutes after lift-off
    approach: '2012-07-07 05:00', // a month before entry
    hour: '2012-08-06 04:00', // a minute a row from here
    edl: ['2012-08-06 05:03', '2012-08-06 05:21', 1080], // a second a row: entry, descent and landing
    end: '2012-08-06 05:21',
  },
  perseverance: {
    name: 'Perseverance', horizons: '-168', mmgis: 'M20',
    start: '2020-07-30 12:53', // an hour after lift-off
    approach: '2021-01-19 20:00',
    hour: '2021-02-18 19:30',
    edl: ['2021-02-18 20:30', '2021-02-18 21:00', 1800],
    end: '2021-02-18 21:00',
  },
};

const rover = ROVERS[process.argv[2]];
if (!rover) throw new Error(`Usage: node scripts/fetch-rover.mjs ${Object.keys(ROVERS).join('|')}`);
const slug = process.argv[2];
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', `${slug}.json`);
const CACHE = process.env.HORIZONS_CACHE;
const { dense } = createHorizons(rover.horizons);

// ---- The flight ----

/** The Julian date of a time as Horizons takes it. */
const toJd = (iso) => Date.parse(`${iso} UTC`) / 86400000 + 2440587.5;
const distance = (flat, i) => Math.hypot(flat[7 * i + 1], flat[7 * i + 2], flat[7 * i + 3]);
const jdOf = (flat, i) => flat[7 * i];
/** A track thinned to the samples needed to follow it within `relative` of its distance (at least floorKm), then rounded. */
const thin = (rows, relative, floorKm, maxAngleDeg, digits) => pack(thinTrack(rows, {
  tolerance: (p) => Math.max(floorKm, relative * Math.hypot(p[0], p[1], p[2])),
  maxAngleDeg,
}), digits);

const tracks = {};
const events = {};

console.log(`${rover.name}: around the Sun`);
tracks.sun = thin(await dense(SUN, [
  [rover.start, isoDate(toJd(rover.end) - 3), '6 h'],
  [isoDate(toJd(rover.end) - 3), rover.end, '1 h'],
]), 2e-6, 5, 3);
events.launch = tracks.sun[0];

console.log('Around Earth after launch');
const later = (days) => isoDate(toJd(rover.start) + days);
tracks.earth = thin(await dense(EARTH, [
  [rover.start, later(0.3), '2 m'],
  [later(0.3), later(3), '30 m'],
  [later(3), later(21), '6 h'],
]), 1e-4, 0.5, 3);

console.log('Around Mars');
const mars = await dense(MARS, [
  [rover.approach, rover.hour, '1 h'],
  [rover.hour, rover.edl[0], '1 m'],
  [rover.edl[0], rover.edl[1], String(rover.edl[2])], // a bare number is that many equal steps
]);
const n = mars.length / 7;
// The first time inside the entry interface, between the two samples it falls between.
let i = 0;
while (i < n && distance(mars, i) >= ENTRY_RADIUS_KM) i++;
if (i === 0 || i === n) throw new Error('The Mars track does not cross the entry interface');
const f = (distance(mars, i - 1) - ENTRY_RADIUS_KM) / (distance(mars, i - 1) - distance(mars, i));
events.entry = Number((jdOf(mars, i - 1) + f * (jdOf(mars, i) - jdOf(mars, i - 1))).toFixed(6));
// The rover is on the ground from the first sample at its final distance from the centre.
const ground = distance(mars, n - 1);
let land = n - 1;
while (land > 0 && Math.abs(distance(mars, land - 1) - ground) < 1e-5) land--;
events.landing = Number(jdOf(mars, land).toFixed(6));
// A minute on the ground is enough to end the track.
const keep = mars.slice(0, 7 * (land + 61));
tracks.mars = thin(keep, 1e-5, 0.002, 3, [6, 3, 6]);
const clock = (jd) => new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 19);
console.log(`Entry ${clock(events.entry)}, landing ${clock(events.landing)} (TDB), ${distance(mars, land).toFixed(3)} km from Mars' centre`);

// ---- The drives ----

/** An MMGIS layer: 'waypoints' or 'traverse', kept in HORIZONS_CACHE if set. */
async function layer(kind) {
  const url = `${MMGIS}/${rover.mmgis}/Layers/json/${rover.mmgis}_${kind}.json`;
  const cached = CACHE && join(CACHE, `${createHash('sha1').update(url).digest('hex')}.json`);
  let text = cached ? await readFile(cached, 'utf8').catch(() => null) : null;
  if (!text) {
    const res = await fetch(url, { headers: { 'User-Agent': 'solar-system-sim' } });
    if (!res.ok) throw new Error(`MMGIS: HTTP ${res.status} for ${url}`);
    text = await res.text();
    JSON.parse(text);
    if (cached) await mkdir(CACHE, { recursive: true }).then(() => writeFile(cached, text));
  }
  return JSON.parse(text).features;
}

const [landed, ...allDrives] = (await layer('waypoints')).map((feature) => feature.properties);
let drives = allDrives;
let traverse = await layer('traverse');
const segmentOf = new Map(traverse.map((feature) => [feature.properties.toRMC, feature.properties]));
if (slug === 'perseverance') {
  // Mid-drive localisations ('m') report part of a drive that the next one then repeats, and
  // other localisations have no drive of their own. A drive filed twice is filed again, longer.
  drives = drives.filter((w) => w.final === 'y' && segmentOf.has(w.RMC));
  const own = new Set(drives.map((w) => segmentOf.get(w.RMC)));
  traverse = traverse.filter((feature) => own.has(feature.properties));
}

// The route, as [lat, lon] points in order, repeated points dropped.
const route = [];
let jumps = 0; // where one line does not begin where the last ended
for (const feature of traverse) {
  const g = feature.geometry;
  for (const line of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
    if (route.length && Math.hypot(...[0, 1].map((a) => line[0][1 - a] - route.at(-1)[a])) * (MARS_RADIUS_KM * 1000 * Math.PI) / 180 > 0.5) jumps++;
    for (const [lon, lat] of line) {
      const p = route.at(-1);
      if (!p || p[0] !== lat || p[1] !== lon) route.push([lat, lon]);
    }
  }
}
const site = { latDeg: landed.lat, lonDeg: landed.lon };

// Metres on the ground, east and north of the landing site; good to centimetres over 40 km.
const M_PER_DEG = (MARS_RADIUS_KM * 1000 * Math.PI) / 180;
const COS_LAT = Math.cos((site.latDeg * Math.PI) / 180);
const toMetres = ([lat, lon]) => [(lon - site.lonDeg) * COS_LAT * M_PER_DEG, (lat - site.latDeg) * M_PER_DEG];
const xy = route.map(toMetres);
const along = [0];
for (let k = 1; k < xy.length; k++) along.push(along[k - 1] + Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]));

/** Where on the route (distance along it, and metres off it) a point is, looking on from `from` metres along it. */
function snap(p, from, window) {
  let k = 0;
  while (k < xy.length - 2 && along[k + 1] <= from) k++;
  let best = { along: from, off: Infinity };
  for (; k < xy.length - 1 && along[k] <= from + window; k++) {
    const [ax, ay] = xy[k], [bx, by] = xy[k + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)));
    const off = Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy));
    if (off < best.off) best = { along: Math.max(from, along[k] + t * Math.sqrt(dx * dx + dy * dy)), off };
  }
  return best;
}

/** Indices of the points of a route (metres) kept to stay within toleranceM of it; Douglas-Peucker. */
function simplify(points, toleranceM) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], dx = points[b][0] - ax, dy = points[b][1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1, worstOff = toleranceM;
    for (let k = a + 1; k < b; k++) {
      const t = len2 ? Math.max(0, Math.min(1, ((points[k][0] - ax) * dx + (points[k][1] - ay) * dy) / len2)) : 0;
      const off = Math.hypot(points[k][0] - (ax + t * dx), points[k][1] - (ay + t * dy));
      if (off > worstOff) [worst, worstOff] = [k, off];
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return [...keep.keys()].filter((k) => keep[k]);
}

const kept = simplify(xy, 0.5);
const path = kept.flatMap((k) => route[k].map((x) => Number(x.toFixed(7))));
const pathAlongM = kept.map((k) => Number(along[k].toFixed(2)));

// The landing: the rover's first localisation is where it came down, and the route starts there.
const landing = [0, events.landing, events.landing, 0, 0, Number(landed.elev_geoid.toFixed(2)), Number(landed.yaw.toFixed(1))];
const rows = [landing];
const here = { lonDeg: site.lonDeg, landingJd: events.landing };
let prev = { along: 0, odometer: 0, end: events.landing };
let worstOff = 0, repaired = 0, clamped = 0;
const sharing = new Map(); // drives per sol, for Curiosity
for (const w of drives) sharing.set(w.sol, (sharing.get(w.sol) ?? 0) + 1);
const seen = new Map();
for (const w of drives) {
  const s = snap(toMetres([w.lat, w.lon]), prev.along, 5000);
  worstOff = Math.max(worstOff, s.off);
  let start, end;
  if (slug === 'perseverance') {
    const { SCLK_START, SCLK_END } = segmentOf.get(w.RMC);
    [start, end] = [SCLK_START, SCLK_END].map((sclk) => 2451545 + sclk / 86400 - TT_MINUS_UTC_DAYS);
    // Drives that overlap in the file: this one starts when the last ended.
    if (start < prev.end) { start = prev.end; clamped++; }
    end = Math.max(start, end);
  } else {
    const share = sharing.get(w.sol), k = seen.get(w.sol) ?? 0;
    seen.set(w.sol, k + 1);
    const from = 12 + (3 * k) / share, to = 12 + (3 * (k + 1)) / share;
    [start, end] = [jdOfSol(w.sol, from, here), jdOfSol(w.sol, to, here)];
  }
  const odometer = Math.max(prev.odometer, w.dist_total_m);
  if (odometer !== w.dist_total_m) repaired++;
  rows.push([w.sol, Number(start.toFixed(6)), Number(end.toFixed(6)), Number(s.along.toFixed(2)), Number(odometer.toFixed(2)), Number(w.elev_geoid.toFixed(2)), Number(w.yaw.toFixed(1))]);
  prev = { along: s.along, odometer, end };
}

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: `NASA/JPL Horizons (ssd.jpl.nasa.gov), ${rover.name} (${rover.horizons}); NASA/JPL MMGIS (mars.nasa.gov/mmgis-maps), ${rover.mmgis} waypoints and traverse`,
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]; drive: JDs in UTC, lat/lon in degrees on Mars, planetocentric, east',
  tracks,
  events,
  site: { latDeg: Number(site.latDeg.toFixed(7)), lonDeg: Number(site.lonDeg.toFixed(7)) },
  drive: { waypoints: rows, path, pathAlongM },
}));
const last = rows.at(-1);
console.log(`Launch track from ${isoDate(events.launch)}; ${Object.entries(tracks).map(([k, t]) => `${k} ${t.length / 7}`).join(', ')} samples`);
console.log(`Site ${site.latDeg}, ${site.lonDeg}`);
console.log(`${rows.length} waypoints to sol ${last[0]}, ${(last[4] / 1000).toFixed(2)} km on the odometer, ${(along.at(-1) / 1000).toFixed(2)} km of route (${jumps} places where it jumps) thinned to ${kept.length} of ${xy.length} points`);
console.log(`Waypoints are at most ${worstOff.toFixed(1)} m off the route; ${repaired} odometer readings repaired, ${clamped} drives started late`);
