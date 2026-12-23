// Downloads one satellite's current element set from CelesTrak into data/, for
// scripts/fetch-iss.mjs and scripts/fetch-hubble.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTle } from '../../src/astro/satellites.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

/** Writes data/<file> for the satellite with NORAD's number `catalog`; a local TLE file (`from`) skips the download. */
export async function fetchElementSet({ catalog, name, file, from }) {
  let text;
  if (from) {
    text = await readFile(from, 'utf8');
  } else {
    const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${catalog}&FORMAT=tle`, { headers: { 'User-Agent': 'solar-system-sim' } });
    if (!res.ok) {
      console.error(`Download failed: HTTP ${res.status}`);
      process.exit(1);
    }
    text = await res.text();
  }
  const [set] = parseTle(text);
  if (!set) {
    console.error('No element set found.');
    process.exit(1);
  }
  const date = new Date((set.epochJd - 2440587.5) * 86400000).toISOString();
  await mkdir(DATA, { recursive: true });
  await writeFile(join(DATA, file), `${JSON.stringify({
    source: `CelesTrak (celestrak.org), NORAD ${catalog}`,
    date,
    tle: text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean),
    ...set,
  }, null, 1)}\n`);
  console.log(`${name} as tracked on ${date} → data/${file}`);
}
