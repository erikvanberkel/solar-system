// Reading a spacecraft's trajectory from JPL Horizons: vector tables around
// any body, merged, thinned and rounded into the tracks the app loads (see
// src/astro/trajectory.js), the closest approaches on them, and the data file
// they go in. Used by the fetch script of every spacecraft with such a path.
// Set HORIZONS_CACHE to a folder to keep Horizons' answers between runs.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrack, minimize, thinTrack } from '../../src/astro/trajectory.js';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const CACHE = process.env.HORIZONS_CACHE;
const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

export const HOUR = 1 / 24, MINUTE = 1 / 1440;

/** A Julian date as Horizons takes a time, to the minute. */
export const isoDate = (jd) => new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 16).replace('T', ' ');

/** A flat track as rows of seven. */
export const rows7 = (flat) => Array.from({ length: flat.length / 7 }, (_, i) => flat.slice(7 * i, 7 * i + 7));

/**
 * Rounds a track's numbers to what the app needs: its times, positions and
 * velocities to `digits` decimals each, 0.1 s, 100 m and 1 mm/s unless given.
 */
export const pack = (rows, [jd, km, kmS] = [6, 1, 6]) => rows.map((x, i) => {
  const k = i % 7;
  return Number(x.toFixed(k === 0 ? jd : k < 4 ? km : kmS));
});

/**
 * A track thinned to the samples needed to follow it within `relative` of its
 * distance from the body it goes round (at least floorKm), no two more than
 * maxAngleDeg apart as seen from the body, then rounded to `digits` (as for pack).
 */
export const thinAround = (rows, relative, floorKm, maxAngleDeg, digits) => pack(thinTrack(rows, {
  tolerance: (p) => Math.max(floorKm, relative * Math.hypot(p[0], p[1], p[2])),
  maxAngleDeg,
}), digits);

/** Closest approach on a track: { jd, distanceKm, speedKmS }, timed to the second. */
export function closest(flat) {
  const t = createTrack(flat);
  const d = (jd) => Math.hypot(...t.at(jd));
  let best = t.start;
  for (const jd of t.times) if (d(jd) < d(best)) best = jd;
  const i = t.times.indexOf(best);
  const jd = minimize(d, t.times[Math.max(0, i - 1)], t.times[Math.min(t.count - 1, i + 1)]);
  return { jd: Number(jd.toFixed(6)), distanceKm: Math.round(d(jd)), speedKmS: Number(Math.hypot(...t.state(jd).v).toFixed(2)) };
}

/** The times of the local minima of the distance in a track (flat rows), below limitKm. */
export function dips(flat, limitKm) {
  const out = [];
  const r = (i) => Math.hypot(flat[7 * i + 1], flat[7 * i + 2], flat[7 * i + 3]);
  for (let i = 1; i < flat.length / 7 - 1; i++) if (r(i) < r(i - 1) && r(i) <= r(i + 1) && r(i) < limitKm) out.push(flat[7 * i]);
  return out;
}

/** The rows of a vector table in Horizons' answer, as [JD, x, y, z (km), vx, vy, vz (km/s)]; `asked` names the table if there is none. */
export function tableRows(text, asked) {
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) throw new Error(`Horizons returned no data for ${asked}:\n${text.slice(0, 600)}`);
  return body.trim().split('\n').map((line) => {
    const c = line.split(',');
    return [Number(c[0]), ...c.slice(2, 8).map(Number)];
  });
}

/**
 * Writes a spacecraft's tracks and events to data/<file>, and returns how many
 * samples the tracks have. `frame` is given if the times are not TDB.
 */
export async function writeTracks(file, {
  source, frame = 'ecliptic J2000; rows of [JD (TDB), x, y, z (km), vx, vy, vz (km/s)]', events, tracks,
}) {
  await mkdir(DATA, { recursive: true });
  await writeFile(join(DATA, file), JSON.stringify({ source, fetched: new Date().toISOString().slice(0, 10), frame, events, tracks }));
  return Object.values(tracks).reduce((n, rows) => n + rows.length / 7, 0);
}

/**
 * Horizons' tables for one spacecraft, by its Horizons id (MESSENGER is '-236').
 * timeType: 'UT' for times in UT, both asked for and in the rows; TDB if left out.
 * log: print each time span of a track once it is in.
 */
export function createHorizons(target, { timeType, log = false } = {}) {
  /** Horizons' answer to a query, kept in HORIZONS_CACHE if set and `complete(text)` says it is whole. */
  async function horizons(query, complete) {
    const params = new URLSearchParams({ format: 'text', COMMAND: `'${target}'`, ...query });
    const cached = CACHE && join(CACHE, `${createHash('sha1').update(params.toString()).digest('hex')}.txt`);
    let text = cached ? await readFile(cached, 'utf8').catch(() => null) : null;
    if (!text) {
      const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': 'solar-system-sim' } });
      if (!res.ok) throw new Error(`Horizons: HTTP ${res.status}`);
      text = await res.text();
      if (cached && complete(text)) await mkdir(CACHE, { recursive: true }).then(() => writeFile(cached, text));
    }
    return text;
  }

  /** Rows of [JD, x, y, z (km), vx, vy, vz (km/s)] around `center`, ecliptic J2000. */
  async function vectors(center, start, stop, step) {
    const text = await horizons({
      OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
      CENTER: `'${center}'`, START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: `'${step}'`,
      ...(timeType && { TIME_TYPE: timeType }), // left out if not given, which keeps the names of answers already in HORIZONS_CACHE
      REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', VEC_TABLE: '2', CSV_FORMAT: 'YES', OUT_UNITS: 'KM-S',
    }, (t) => t.includes('$$SOE'));
    return tableRows(text, `${center} ${start}..${stop}`);
  }

  /** Several time spans ([start, stop, step]) at different steps, merged into one flat, sorted track. */
  async function dense(center, spans) {
    const byTime = new Map();
    for (const [start, stop, step] of spans) {
      for (const row of await vectors(center, start, stop, step)) byTime.set(row[0].toFixed(6), row);
      if (log) console.log(`  ${center}  ${start} → ${stop}  every ${step}`);
    }
    return [...byTime.values()].sort((a, b) => a[0] - b[0]).flat();
  }

  /** The closest approach within a couple of hours of aroundJd, sampled every minute. */
  async function closestNear(center, aroundJd) {
    return closest(await dense(center, [[isoDate(aroundJd - 2 * HOUR), isoDate(aroundJd + 2 * HOUR), '1 m']]));
  }

  /** A flyby's track from `hours` before to `hours` after its closest approach near aroundJd, densest at it: { rows, jd, distanceKm, speedKmS }. */
  async function flyby(center, aroundJd, hours) {
    const { jd: ca } = await closestNear(center, aroundJd);
    const rows = await dense(center, [
      [isoDate(ca - hours * HOUR), isoDate(ca + hours * HOUR), '1 h'],
      [isoDate(ca - 6 * HOUR), isoDate(ca + 6 * HOUR), '5 m'],
      [isoDate(ca - HOUR), isoDate(ca + HOUR), '1 m'],
    ]);
    return { rows, ...closest(rows) };
  }

  return { horizons, vectors, dense, closestNear, flyby };
}
