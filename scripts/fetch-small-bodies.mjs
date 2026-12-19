// Downloads the orbits of the larger asteroids and of a handful of well-known
// comets from JPL's Small-Body Database (https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html)
// and writes data/asteroids.bin (seven numbers an asteroid, see
// src/astro/smallBodies.js) and data/small-bodies.json (what the numbers mean,
// the counts, and the comets). Dev tool only: the app itself never touches the
// network.
// Usage: node scripts/fetch-small-bodies.mjs
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api';
const DEG = Math.PI / 180;
const GAUSS_K = 0.01720209895; // radians a day at 1 AU

// Every asteroid brighter than this absolute magnitude: roughly, wider than 5 km.
const H_LIMIT = 14.5;
// Orbits this stretched are left out: there are a handful, and the app's quick
// way of finding a place on an orbit does not suit them.
const MAX_E = 0.9;

// JPL's orbit classes, gathered into the four groups the app colours.
const GROUPS = ['belt', 'trojans', 'near', 'outer'];
const GROUP_OF = {
  IMB: 'belt', MBA: 'belt', OMB: 'belt', MCA: 'belt', AST: 'belt',
  TJN: 'trojans',
  AMO: 'near', APO: 'near', ATE: 'near', IEO: 'near',
  CEN: 'outer', TNO: 'outer',
};

// The comets, by JPL's primary designation, with how long a tail each is given at 1 AU
// from the Sun relative to Halley's (the app's choice: see src/astro/smallBodies.js).
const COMETS = [
  { pdes: '1P', id: 'halley', tail: 1, text: 'The most famous comet, back every 75 years or so and recorded since 240 BC. Edmond Halley worked out in 1705 that the comets of 1531, 1607 and 1682 were one and the same. In 1986 the Giotto probe flew within 600 km of its nucleus, a dark lump 15 km long.' },
  { pdes: '2P', id: 'encke', tail: 0.3, text: 'The comet with the shortest known period, 3.3 years, never farther out than the asteroid belt. Dust it has shed makes the Taurid meteors every autumn.' },
  { pdes: '67P', id: 'churyumov-gerasimenko', tail: 0.3, text: 'The comet the Rosetta spacecraft orbited for two years from 2014: two lobes joined by a neck, 4 km across. The lander Philae set down on it in November 2014, the first landing on a comet.' },
  { pdes: '109P', id: 'swift-tuttle', tail: 0.9, text: 'A big comet, its nucleus 26 km wide, that comes round every 133 years. Earth runs through its trail of dust every August: the Perseid meteors.' },
  { pdes: '12P', id: 'pons-brooks', tail: 0.7, text: 'A comet with a 71-year orbit, known for its sudden outbursts. It last passed the Sun in April 2024, when it could be seen with the naked eye.' },
  { pdes: '55P', id: 'tempel-tuttle', tail: 0.3, text: 'The parent of the Leonid meteors, on a 33-year orbit that reaches out to Uranus. When Earth crosses its fresh trail the Leonids become a storm, as in 1833 and 1966.' },
  { pdes: '1995 O1', id: 'hale-bopp', tail: 1.6, text: 'The great comet of 1997, visible to the naked eye for a record 18 months. Its nucleus is huge, some 60 km wide. It will not be back for over two thousand years.' },
  { pdes: '1996 B2', id: 'hyakutake', tail: 1.6, text: 'The great comet of 1996, which passed only 15 million km from Earth. The Ulysses spacecraft crossed its gas tail more than 500 million km from the comet: the longest tail ever found.' },
  { pdes: '2020 F3', id: 'neowise', tail: 1.1, text: 'The brightest comet in northern skies since Hale-Bopp, found by the NEOWISE space telescope in March 2020 and easy to see that July. Its orbit takes it out for some 6,800 years.' },
];

async function query(params) {
  const url = `${API}?${new URLSearchParams(params)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const { fields, data } = await res.json();
  return data.map((row) => Object.fromEntries(fields.map((f, i) => [f, row[i]])));
}

console.log(`asteroids brighter than H = ${H_LIMIT} …`);
const rows = await query({
  fields: 'pdes,class,epoch,e,a,i,om,w,ma',
  'sb-kind': 'a',
  'sb-cdata': JSON.stringify({ AND: [`H|LT|${H_LIMIT}`] }),
});

// Each asteroid's place on its orbit is carried to one date, the one most of them are given for.
const epochs = new Map();
for (const r of rows) epochs.set(r.epoch, (epochs.get(r.epoch) ?? 0) + 1);
const epochJd = Number([...epochs].sort((a, b) => b[1] - a[1])[0][0]);

const kept = rows
  .map((r) => ({ a: +r.a, e: +r.e, i: +r.i, om: +r.om, w: +r.w, ma: +r.ma, epoch: +r.epoch, group: GROUPS.indexOf(GROUP_OF[r.class]) }))
  .filter((r) => r.group >= 0 && r.a > 0 && r.e < MAX_E && [r.i, r.om, r.w, r.ma, r.epoch].every(Number.isFinite));
const out = new Float32Array(7 * kept.length);
const counts = Object.fromEntries(GROUPS.map((g) => [g, 0]));
kept.forEach((r, k) => {
  const perDay = GAUSS_K / r.a ** 1.5;
  const m = (r.ma * DEG + perDay * (epochJd - r.epoch)) % (2 * Math.PI);
  out.set([r.a, r.e, r.i * DEG, r.om * DEG, r.w * DEG, m, r.group], 7 * k);
  counts[GROUPS[r.group]]++;
});
await writeFile(join(ROOT, 'data', 'asteroids.bin'), new Uint8Array(out.buffer));
console.log(`  ${kept.length} of ${rows.length} kept`, counts);

console.log('comets …');
const all = await query({ fields: 'pdes,name,prefix,epoch,e,q,i,om,w,tp,per', 'sb-kind': 'c', 'full-prec': 'true' });
const comets = COMETS.map(({ pdes, id, tail, text }) => {
  const r = all.find((c) => c.pdes === pdes);
  if (!r) throw new Error(`comet ${pdes} not found`);
  if (!(+r.e < 1)) throw new Error(`comet ${pdes} is not on a closed orbit`);
  return {
    id, name: r.name, designation: /^\d+P$/.test(pdes) ? `${pdes}/${r.name}` : `${r.prefix}/${pdes}`, tail, text,
    qAu: +r.q, e: +r.e, iDeg: +r.i, nodeDeg: +r.om, periDeg: +r.w, perihelionJd: +r.tp, periodDays: +r.per, epochJd: +r.epoch,
  };
});

await writeFile(
  join(ROOT, 'data', 'small-bodies.json'),
  `${JSON.stringify({
    source: 'NASA/JPL Small-Body Database',
    fetched: new Date().toISOString().slice(0, 10),
    asteroids: { file: 'asteroids.bin', count: kept.length, hLimit: H_LIMIT, epochJd, groups: GROUPS, counts },
    comets,
  }, null, 1)}\n`,
);
console.log(`  ${comets.map((c) => c.name).join(', ')}`);
