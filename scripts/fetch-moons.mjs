// Downloads JPL's tables of the moons of the planets and Pluto, fits each
// moon's timing to JPL Horizons and writes src/data/moonCatalog.js. Dev tool
// only: the app itself never touches the network.
// Usage: node scripts/fetch-moons.mjs
//
// Each moon follows a mean orbit (src/astro/moonOrbits.js): an ellipse whose
// plane and size come from JPL's mean elements table. The table's lap times
// and turning rates are printed too coarsely to carry a moon across decades,
// so the timing is fitted to Horizons' positions, every 30 days from 1975 to
// 2035 (or over the years Horizons has). Every other position is held back to
// measure the fit; a moon more than 20° off somewhere in those years is marked
// as not pinned down. The shape (e and tilt) is the table's, or the average
// over the fitted years where that fits the held-back positions better: some
// outer moons keep far from the table's shape in these years. Sizes: JPL's
// measured radius, else Wikipedia's estimate. Discovery: who, from JPL's table;
// the years discovered and announced from Wikipedia, else the year from JPL.
//
// Horizons' answers are kept in .cache/moons/<code>.txt and reused, so a run
// that stops part-way (there are about 460 moons to ask for) picks up where
// it left off.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitBestShape } from './lib/orbit-fit.mjs';
import {
  parseElements, parsePhysical, parseDiscovery, parseWikipediaList, displayName, moonId, matchKey,
} from './lib/moon-tables.mjs';
import { bodyOrientation, IAU } from '../src/astro/rotation.js';
import { equToEcl } from '../src/astro/frames.js';
import { J2000_JD } from '../src/astro/time.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = join(ROOT, 'src', 'data', 'moonCatalog.js');
const CACHE = join(ROOT, '.cache', 'moons');
const HEADERS = { 'User-Agent': 'solar-system-sim' };
const ELEMENTS = 'https://ssd.jpl.nasa.gov/sats/elem/';
const PHYSICAL = 'https://ssd.jpl.nasa.gov/sats/phys_par/';
const DISCOVERY = 'https://ssd.jpl.nasa.gov/sats/discovery.html';
const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php?action=parse&page=List_of_natural_satellites&prop=wikitext&format=json&formatversion=2';
const HORIZONS = 'https://ssd.jpl.nasa.gov/api/horizons.api';

const FIT_YEARS = [1975, 2035];
const PLANETS = ['earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']; // from the Sun outward
const CENTER = { earth: 399, mars: 499, jupiter: 599, saturn: 699, uranus: 799, neptune: 899, pluto: 999 };
// GM of each planet with its moons, km³/s².
const SYSTEM_GM = {
  earth: 403503.2, mars: 42828.4, jupiter: 126712764.1, saturn: 37940584.8, uranus: 5794556.4, neptune: 6836527.1, pluto: 975.5,
};
// The app moves the Moon, Io, Enceladus, Titan, Triton and Charon its own way, so
// their fits are only reported; the fifteen others must come within 2°.
const NEW_MAJOR = [
  'phobos', 'deimos', 'europa', 'ganymede', 'callisto', 'mimas', 'tethys', 'dione', 'rhea', 'iapetus',
  'miranda', 'ariel', 'umbriel', 'titania', 'oberon',
];
const MAJOR = ['moon', 'io', 'enceladus', 'titan', 'triton', 'charon', ...NEW_MAJOR];
const MAJOR_LIMIT_DEG = 2;
const PLACE_KNOWN_DEG = 20;
const MIN_SAMPLES = 4; // two to fit a line through, two to check it
// JPL's elements page misspells two names. Checked: these two are the only
// moons its discovery page has under no matching name, and that page and
// Wikipedia both spell them Megaclite (Jupiter XIX) and Philophrosyne.
const NAME_FIXES = { Magaclite: 'Megaclite', Philophrosyn: 'Philophrosyne' };

const DEG = Math.PI / 180;
const wrap360 = (deg) => ((deg % 360) + 360) % 360;
const round = (x, digits) => Number(x.toFixed(digits));
const unit = (v) => v.map((x) => x / Math.hypot(...v));

/** A page's text; a busy server is asked again, twice, after a pause. */
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: HEADERS }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) return res.text();
    if (attempt === 3) throw new Error(`${url}: ${res.status}`);
    await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
  }
}

/**
 * Horizons' answer for one moon: its place and speed around its planet every
 * 30 days, ecliptic J2000 km and km/s, times TDB. When Horizons has no
 * ephemeris before or after some date, it is asked again inside those limits.
 * Returns '' (and keeps nothing) when it has no positions at all.
 */
async function horizonsReply(code, planet) {
  const file = join(CACHE, `${code}.txt`);
  const cached = await readFile(file, 'utf8').catch(() => null);
  if (cached) return cached;
  let [start, stop] = FIT_YEARS.map((year) => `${year}-01-01`);
  for (let tries = 0; tries < 3; tries++) {
    const params = new URLSearchParams({
      format: 'text', COMMAND: `'${code}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
      CENTER: `'500@${CENTER[planet]}'`, START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: "'30 d'",
      REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', VEC_TABLE: '2', CSV_FORMAT: 'YES', OUT_UNITS: 'KM-S',
    });
    const text = await download(`${HORIZONS}?${params}`);
    if (text.includes('$$SOE')) {
      await mkdir(CACHE, { recursive: true });
      await writeFile(file, text);
      return text;
    }
    // e.g. No ephemeris for target "Pan" prior to A.D. 1949-DEC-27 00:00:00.0000 TDB
    const before = text.match(/prior to A\.D\. (\S+ \S+)/)?.[1];
    const after = text.match(/after A\.D\. (\S+ \S+)/)?.[1];
    if (!before && !after) {
      console.log(`  Horizons has nothing for ${code}: ${text.trim().split('\n').at(-1)}`);
      return '';
    }
    start = before ?? start;
    stop = after ?? stop;
  }
  return '';
}

/** The rows of a Horizons answer as samples { jd, r, v } for fitOrbit. */
function samplesFrom(text) {
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) return [];
  return body.trim().split('\n').map((line) => {
    const c = line.split(',').map(Number);
    return { jd: c[0], r: c.slice(2, 5), v: c.slice(5, 8) };
  });
}

/**
 * The pole of the table's reference plane, ecliptic J2000. JPL measures tilts
 * from the pole a planet spins about; Uranus spins backwards about the IAU's
 * north pole, so for its equator that pole is turned over. Checked: Ariel,
 * tilted 0.0° in the table, averages 179.98° from the IAU's north in Horizons'
 * states over 1975–2035, and with the pole turned over Uranus's five major
 * moons all fit within 0.6°.
 */
function referencePole(moon) {
  if (moon.frame === 'ecliptic') return [0, 0, 1];
  if (moon.frame === 'Laplace') {
    const [ra, dec] = [moon.ra * DEG, moon.dec * DEG];
    return unit(equToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]));
  }
  if (moon.frame === 'equatorial') {
    const { pole } = bodyOrientation(moon.planet, J2000_JD);
    return unit(IAU[moon.planet].W[1] < 0 ? pole.map((x) => -x) : pole);
  }
  throw new Error(`${moon.name}: unknown frame ${moon.frame}`);
}

/** Degrees per day for a period in days, by its size; 0 when the table gives none. */
const perDay = (periodDays) => (periodDays ? 360 / Math.abs(periodDays) : 0);

/**
 * The table's turning rates, degrees per day: the mean longitude's, the
 * node's (backwards: −360/Pnode) and the closest point's. The model's closest
 * point lies at node + ω, and JPL's Papsis is the period of ω alone, so it
 * turns at 360/Papsis − 360/Pnode. Checked against the fits: the Moon's closest
 * point turns at 0.111387°/day, and 360/(5.997 yr) − 360/(18.6 yr) gives
 * 0.111367°/day; Puck's table gives 1.9 and 3.9 years, and its fitted node and
 * closest point both turn in about 3.9 years.
 */
function tableRates(moon) {
  const node = -perDay(moon.Pnode * 365.25);
  return { lon: perDay(moon.P), node, peri: perDay(moon.Papsis * 365.25) + node };
}

/**
 * The table's own timing, for a moon Horizons has no positions for: ω, M and
 * the node at the table's epoch carried back to J2000 at the table's rates.
 */
function tableTiming(moon, rates) {
  const days = moon.epochJd - J2000_JD;
  const peri = moon.node + moon.w;
  return {
    node: [wrap360(moon.node - rates.node * days), rates.node],
    peri: [wrap360(peri - rates.peri * days), rates.peri],
    lon: [wrap360(peri + moon.M - rates.lon * days), rates.lon],
    wobble: null,
  };
}

/** An orbit as stored: angles to 6 decimals, rates to 9, the pole to 12. */
const stored = (o) => ({
  pole: o.pole.map((x) => round(x, 12)),
  aKm: o.aKm,
  e: o.e,
  iDeg: o.iDeg,
  node: [round(o.node[0], 6), round(o.node[1], 9)],
  peri: [round(o.peri[0], 6), round(o.peri[1], 9)],
  lon: [round(o.lon[0], 6), round(o.lon[1], 9)],
  wobble: o.wobble && o.wobble.map((x) => round(x, 6)),
});

console.log('Downloading the tables:');
const elements = parseElements(await download(ELEMENTS));
const physical = parsePhysical(await download(PHYSICAL));
const discovery = parseDiscovery(await download(DISCOVERY));
const wikipedia = parseWikipediaList(JSON.parse(await download(WIKIPEDIA)).parse.wikitext);
console.log(`  ${elements.length} moons, ${physical.length} with measured sizes, ${wikipedia.length} rows on Wikipedia`);

const key = (planet, name) => `${planet}:${matchKey(name)}`;
const physicalByCode = new Map(physical.map((p) => [p.code, p]));
const wikipediaByKey = new Map(wikipedia.map((w) => [key(w.planet, w.name), w]));
const discoveryByKey = new Map();
for (const d of discovery) for (const name of [d.name, ...d.designations]) if (name) discoveryByKey.set(key(d.planet, name), d);

console.log('Fitting each moon to JPL Horizons:');
const catalog = [];
const fits = new Map(); // id → fitBestShape's result, for the report
const noWikipedia = [];
for (const [k, moon] of elements.entries()) {
  const name = displayName(NAME_FIXES[moon.name] ?? moon.name);
  const id = moonId(name);
  const asked = !existsSync(join(CACHE, `${moon.code}.txt`));
  const samples = samplesFrom(await horizonsReply(moon.code, moon.planet));
  if (asked) console.log(`  ${k + 1}/${elements.length} ${name}: ${samples.length} positions`);

  const rates = tableRates(moon);
  const seed = { lon: rates.lon, node: Math.abs(rates.node), peri: Math.abs(rates.peri) }; // the fit takes sizes
  const shape = { pole: referencePole(moon), aKm: moon.a, e: moon.e, iDeg: moon.i };
  const fit = samples.length >= MIN_SAMPLES ? fitBestShape({ samples, ...shape, gm: SYSTEM_GM[moon.planet], seed }) : null;
  const orbit = fit ? fit.orbit : { ...shape, ...tableTiming(moon, rates) };
  if (fit) fits.set(id, fit);

  const measured = physicalByCode.get(moon.code);
  const wiki = wikipediaByKey.get(key(moon.planet, name));
  const found = discoveryByKey.get(key(moon.planet, name));
  if (!wiki) noWikipedia.push(`${name} (${moon.planet})`);
  const radiusFrom = measured?.radiusKm != null ? 'measured' : wiki?.radiusKm != null ? 'estimated' : null;
  // Both years from one source, as JPL and Wikipedia can date a discovery
  // differently (Wikipedia: Larissa 1981, from Voyager's images; JPL: 1989).
  const year = wiki ? wiki.year : found?.year ?? null;
  const announced = wiki?.announced != null && year != null && wiki.announced >= year ? wiki.announced : null;
  catalog.push({
    id,
    name,
    planet: moon.planet,
    jplCode: moon.code,
    orbit: stored(orbit),
    shapeFrom: fit ? fit.shapeFrom : 'table',
    placeKnown: fit ? fit.maxErrDeg <= PLACE_KNOWN_DEG : false,
    fitErrDeg: fit ? round(fit.maxErrDeg, 3) : null,
    radiusKm: measured?.radiusKm ?? wiki?.radiusKm ?? null,
    radiusFrom,
    gmKm3S2: measured?.gmKm3S2 ?? null,
    group: wiki?.group ?? null,
    discovered: { year, announced, by: found?.by ?? null },
  });
}
catalog.sort((a, b) => PLANETS.indexOf(a.planet) - PLANETS.indexOf(b.planet) || a.orbit.aKm - b.orbit.aKm);

// The report.
const label = (m) => `${m.name} (${m.planet})`;
const degrees = (x) => (x == null ? 'no positions' : `${x.toFixed(2)}°`);
console.log(`\nMoons per planet: ${PLANETS.map((p) => `${p} ${catalog.filter((m) => m.planet === p).length}`).join(', ')}; ${catalog.length} in all`);
console.log('\nThe 20 worst fits (largest error at the held-back dates, seen from the planet; rms):');
for (const m of catalog.filter((x) => x.fitErrDeg != null).sort((a, b) => b.fitErrDeg - a.fitErrDeg).slice(0, 20)) {
  console.log(`  ${label(m).padEnd(28)} ${degrees(m.fitErrDeg).padStart(8)}  rms ${fits.get(m.id).rmsErrDeg.toFixed(2)}°`);
}
const lost = catalog.filter((m) => !m.placeKnown);
console.log(`\nNot pinned down (over ${PLACE_KNOWN_DEG}° somewhere, or no positions): ${lost.length}`);
for (const m of lost) console.log(`  ${label(m)}: ${degrees(m.fitErrDeg)}`);
const sizeless = catalog.filter((m) => m.radiusKm == null);
console.log(`\nNo size, measured or estimated: ${sizeless.length}\n  ${sizeless.map(label).join(', ')}`);
console.log(`\nNo match on Wikipedia: ${noWikipedia.length}\n  ${noWikipedia.join(', ')}`);
const averaged = catalog.filter((m) => m.shapeFrom === 'average');
console.log(`\nShape (e, tilt) from the fitted years, fitting better than the table's: ${averaged.length}\n  ${averaged.map(label).join(', ')}`);
console.log('\nMajor moons (largest error):');
for (const id of MAJOR) {
  const m = catalog.find((x) => x.id === id);
  const note = NEW_MAJOR.includes(id) ? '' : '  (moved by the app\'s own code; not checked)';
  console.log(`  ${(m ? label(m) : id).padEnd(22)} ${degrees(m?.fitErrDeg).padStart(12)}  ${m?.shapeFrom ?? ''} shape${note}`);
}

const within = (m) => m?.fitErrDeg != null && m.fitErrDeg <= MAJOR_LIMIT_DEG;
const over = NEW_MAJOR.filter((id) => !within(catalog.find((m) => m.id === id)));
if (over.length) {
  console.error(`\n${over.join(', ')}: over ${MAJOR_LIMIT_DEG}° or missing; keeping the existing ${TARGET}.`);
  process.exit(1);
}

const fetched = new Date().toISOString().slice(0, 10);
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, `// Generated by scripts/fetch-moons.mjs (npm run fetch-moons): do not edit by hand.
// Every known moon of the planets and Pluto. Orbits from JPL's mean elements
// (ssd.jpl.nasa.gov/sats/elem), their timing fitted to JPL Horizons over
// fitYears (src/astro/moonOrbits.js reads them); the orbit's e and tilt are the
// table's or, where that fits better, their average over those years (shapeFrom).
// fitErrDeg is the largest error there, seen from the planet, and placeKnown is
// false over 20° or with no positions to fit. Sizes from JPL (measured) or
// Wikipedia's "List of natural satellites" (estimated). Discoverers from JPL;
// the years discovered and announced from Wikipedia, else the year from JPL.
// Grouped by planet from the Sun outward, nearest first.
export const CATALOG_INFO = { fetched: '${fetched}', fitYears: [${FIT_YEARS.join(', ')}] };

export const MOON_CATALOG = [
${catalog.map((m) => `  ${JSON.stringify(m)},`).join('\n')}
];
`);
console.log(`\n${catalog.length} moons → src/data/moonCatalog.js`);
