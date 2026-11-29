// Downloads the James Webb Space Telescope's flown trajectory from JPL Horizons
// and packs it into data/jwst.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-jwst.mjs
//
// One track around Earth, km and km/s in the ecliptic J2000 frame. Horizons'
// coverage starts at 13:00 UTC, 13 minutes after Webb left its rocket, and
// this script takes it from 13:02. The 15 minutes from separation are filled
// in by integrating Webb's free fall backwards from that first point (run
// forwards over Horizons' own data, the same model is 0.3 km off after 15 minutes).
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'jwst.json');
const JWST = '-170';
const EARTH_MU = 398600.4418; // km³/s²
const SEPARATION_JD = 2459574.0328009; // 25 Dec 2021 12:47:14 UTC, when Webb left the Ariane 5 upper stage

async function vectors(start, stop, step) {
  const params = new URLSearchParams({
    format: 'text', COMMAND: `'${JWST}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
    CENTER: "'500@399'", START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: `'${step}'`,
    REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', VEC_TABLE: '2', CSV_FORMAT: 'YES', OUT_UNITS: 'KM-S', TIME_TYPE: 'UT',
  });
  const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': 'solar-system-sim' } });
  if (!res.ok) throw new Error(`Horizons: HTTP ${res.status}`);
  const text = await res.text();
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) throw new Error(`Horizons returned no data for ${start}..${stop}:\n${text.slice(0, 600)}`);
  console.log(`  ${start} → ${stop}  every ${step}`);
  return body.trim().split('\n').map((line) => {
    const c = line.split(',');
    return [Number(c[0]), ...c.slice(2, 8).map(Number)];
  });
}

/** Free fall around Earth (two-body), integrated with RK4 from state s over dt seconds. */
function fall([x, y, z, vx, vy, vz], dt, step = 1) {
  const acc = (p) => {
    const r = Math.hypot(p[0], p[1], p[2]);
    const k = -EARTH_MU / (r * r * r);
    return [k * p[0], k * p[1], k * p[2]];
  };
  let s = [x, y, z, vx, vy, vz];
  const n = Math.max(1, Math.round(Math.abs(dt) / step));
  const h = dt / n;
  const deriv = (q) => [q[3], q[4], q[5], ...acc(q)];
  const add = (a, b, f) => a.map((v, i) => v + b[i] * f);
  for (let i = 0; i < n; i++) {
    const k1 = deriv(s), k2 = deriv(add(s, k1, h / 2)), k3 = deriv(add(s, k2, h / 2)), k4 = deriv(add(s, k3, h));
    s = s.map((v, j) => v + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
  }
  return s;
}

const byTime = new Map();
for (const [start, stop, step] of [
  ['2021-12-25 13:02', '2021-12-25 16:00', '1 m'],
  ['2021-12-25 16:00', '2021-12-26 12:00', '10 m'],
  ['2021-12-26 12:00', '2022-01-01', '1 h'],
  ['2022-01-01', '2022-02-15', '6 h'],
  ['2022-02-15', new Date().toISOString().slice(0, 10), '2 d'],
]) {
  for (const row of await vectors(start, stop, step)) byTime.set(row[0].toFixed(6), row);
}
const rows = [...byTime.values()].sort((a, b) => a[0] - b[0]);

// The minutes between separation and Horizons' first point, a minute apart.
const first = rows[0];
const filled = [];
for (let jd = SEPARATION_JD; jd < first[0] - 0.5 / 1440; jd += 1 / 1440) {
  filled.push([jd, ...fall(first.slice(1), (jd - first[0]) * 86400)]);
}
const all = [...filled, ...rows];

const flat = all.flatMap(([jd, x, y, z, vx, vy, vz]) => [
  Number(jd.toFixed(7)), ...[x, y, z].map((n) => Number(n.toFixed(2))), ...[vx, vy, vz].map((n) => Number(n.toFixed(6))),
]);
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({
  source: 'NASA/JPL Horizons (ssd.jpl.nasa.gov), James Webb Space Telescope (-170)',
  fetched: new Date().toISOString().slice(0, 10),
  frame: 'geocentric ecliptic J2000; rows of [JD (UTC), x, y, z (km), vx, vy, vz (km/s)]',
  separationJd: SEPARATION_JD,
  // Before this the track is Webb's free fall integrated back from Horizons' first point.
  horizonsFromJd: first[0],
  track: flat,
}));
const r0 = Math.hypot(...all[0].slice(1, 4));
console.log(`${all.length} samples (${filled.length} filled in) → data/jwst.json`);
console.log(`at separation: ${Math.round(r0)} km from Earth's centre, ${Math.round(r0 - 6378)} km up, ${Math.hypot(...all[0].slice(4)).toFixed(2)} km/s`);
