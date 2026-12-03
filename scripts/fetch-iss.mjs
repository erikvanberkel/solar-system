// Downloads the International Space Station's current element set from
// CelesTrak into data/iss.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-iss.mjs [file.tle]   (a local TLE file skips the download)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTle } from '../src/astro/satellites.js';

const SOURCE = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=tle';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'iss.json');

let text;
if (process.argv[2]) {
  text = await readFile(process.argv[2], 'utf8');
} else {
  const res = await fetch(SOURCE, { headers: { 'User-Agent': 'solar-system-sim' } });
  if (!res.ok) {
    console.error(`Download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  text = await res.text();
}
const [iss] = parseTle(text);
if (!iss) {
  console.error('No element set found.');
  process.exit(1);
}
const date = new Date((iss.epochJd - 2440587.5) * 86400000).toISOString();
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, `${JSON.stringify({
  source: 'CelesTrak (celestrak.org), NORAD 25544',
  date,
  tle: text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean),
  ...iss,
}, null, 1)}\n`);
console.log(`ISS as tracked on ${date} → data/iss.json`);
