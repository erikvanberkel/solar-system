// Downloads the current Starlink constellation from CelesTrak and packs it
// into data/starlink.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-starlink.mjs [file.tle]   (a local TLE file skips the download)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTle, buildSnapshot } from '../src/astro/satellites.js';
import { jdFromDate } from '../src/astro/time.js';

const SOURCE = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=tle';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'starlink.json');
const MAX_AGE_DAYS = 30; // older element sets belong to satellites that are no longer tracked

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

const all = parseTle(text);
const newest = Math.max(...all.map((s) => s.epochJd));
const sats = all.filter((s) => newest - s.epochJd <= MAX_AGE_DAYS);
if (sats.length < 1000) {
  console.error(`Only ${sats.length} satellites parsed; keeping the existing snapshot.`);
  process.exit(1);
}

// The snapshot epoch is the newest tracking time, not the download time.
const snapshot = buildSnapshot(sats, Number(newest.toFixed(5)));
const date = new Date((snapshot.epochJd - 2440587.5) * 86400000).toISOString();
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, JSON.stringify({ source: 'CelesTrak (celestrak.org), Starlink group', date, ...snapshot }));
console.log(`${snapshot.count} satellites as of ${date} (${all.length - sats.length} stale dropped) → data/starlink.json`);
if (jdFromDate(new Date()) - snapshot.epochJd > 3) console.warn('Warning: the newest element set is more than 3 days old.');
