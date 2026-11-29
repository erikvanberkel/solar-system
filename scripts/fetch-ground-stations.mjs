// Downloads the list of Starlink ground stations (gateways) and packs the
// operational ones into data/ground-stations.json. Dev tool only: the app
// itself never touches the network.
// Usage: node scripts/fetch-ground-stations.mjs
//
// Source: a March 2026 copy of juliensimon/starlink-ground-stations on Hugging
// Face (CC BY 4.0), compiled from Starlink Insider's community list and FCC
// filings. The upstream dataset has since dropped every site outside the US,
// so the copy is used. SpaceX does not publish its sites; coordinates are approximate.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATASET = '28hery/starlink-ground-stations';
const ROWS = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(DATASET)}&config=gateways&split=train`;
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'ground-stations.json');
const PAGE = 100;
const SAME_SITE_DEG = 0.01; // two entries this close are one site listed twice

const rows = [];
for (let offset = 0; ; offset += PAGE) {
  const res = await fetch(`${ROWS}&offset=${offset}&length=${PAGE}`, { headers: { 'User-Agent': 'solar-system-sim' } });
  if (!res.ok) {
    console.error(`Download failed: HTTP ${res.status}`);
    process.exit(1);
  }
  const page = await res.json();
  rows.push(...page.rows.map((r) => r.row));
  if (rows.length >= page.num_rows_total || page.rows.length === 0) break;
}

const stations = [];
const round = (x) => Number(x.toFixed(4));
for (const r of rows) {
  if (r.status !== 'operational' || !Number.isFinite(r.lat) || !Number.isFinite(r.lon)) continue;
  const name = r.name.trim();
  const twice = stations.some(
    ([n, lat, lon]) => n === name || (Math.abs(lat - r.lat) < SAME_SITE_DEG && Math.abs(lon - r.lon) < SAME_SITE_DEG),
  );
  if (!twice) stations.push([name, round(r.lat), round(r.lon)]);
}
stations.sort((a, b) => a[0].localeCompare(b[0]));

if (stations.length < 150) {
  console.error(`Only ${stations.length} operational stations found; keeping the existing file.`);
  process.exit(1);
}

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(
  TARGET,
  JSON.stringify({
    source: `huggingface.co/datasets/${DATASET} (copy of juliensimon/starlink-ground-stations; Starlink Insider and FCC filings)`,
    license: 'CC BY 4.0',
    date: new Date().toISOString(),
    stations,
  }),
);
console.log(`${stations.length} operational ground stations (${rows.length} listed) → data/ground-stations.json`);
