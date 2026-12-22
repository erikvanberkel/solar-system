// Fetches the ground under a launch from Cape Canaveral, for the guided tour:
// three pictures round Launch Complex 41, each sharper and smaller than the last,
// written into textures/launch/. Dev tool only: the app itself never touches the
// network. Needs Windows (see lib/windows-image.mjs).
// Usage: node scripts/fetch-launch-ground.mjs
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';
import { LAUNCH_GROUND } from '../src/astro/launchSite.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
const TERRA_DAY = '2019-09-21'; // a September morning with small clouds over Florida and none over the Cape

const box = ({ west, south, east, north }) => [west, south, east, north].join(',');
/** NASA's Terra satellite, true colour, clouds and all. */
const terra = (bounds, size) => 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1'
  + `&LAYERS=MODIS_Terra_CorrectedReflectance_TrueColor&SRS=EPSG:4326&BBOX=${box(bounds)}&WIDTH=${size}&HEIGHT=${size}&FORMAT=image/jpeg&TIME=${TERRA_DAY}`;
/** The US Geological Survey's aerial pictures. */
const aerial = (bounds, size) => 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
  + `?bbox=${box(bounds)}&bboxSR=4326&imageSR=4326&size=${size},${size}&format=png&f=image`;

/**
 * The aerial pictures stop a few km out to sea, and are white beyond. Paints
 * that (a bottom-up 24-bit BMP, in place) with the sea at the edge of what was
 * pictured, evened out from row to row.
 */
function fillSea(bmp, size) {
  const start = bmp.readUInt32LE(10);
  const stride = (size * 3 + 3) & ~3;
  const at = (x, row) => start + row * stride + x * 3;
  const blank = (p) => bmp[p] > 248 && bmp[p + 1] > 248 && bmp[p + 2] > 248;
  const REACH = 60; // pixels of sea looked at beside the edge
  const edges = [], colours = [];
  for (let row = 0; row < size; row++) {
    let x = size - 1;
    while (x >= 0 && blank(at(x, row))) x--;
    edges.push(x + 1);
    const sum = [0, 0, 0];
    for (let k = 4; k < REACH; k++) for (let c = 0; c < 3; c++) sum[c] += bmp[at(Math.max(0, x - k), row) + c];
    colours.push(sum.map((s) => s / (REACH - 4)));
  }
  const EVEN = 90; // rows
  for (let row = 0; row < size; row++) {
    if (edges[row] >= size) continue;
    const near = colours.slice(Math.max(0, row - EVEN), row + EVEN).filter((_, i) => edges[Math.max(0, row - EVEN) + i] < size);
    const sea = [0, 1, 2].map((c) => near.reduce((s, v) => s + v[c], 0) / near.length);
    for (let x = Math.max(0, edges[row] - REACH); x < size; x++) {
      const w = Math.min(1, (x - edges[row] + REACH) / REACH);
      for (let c = 0; c < 3; c++) bmp[at(x, row) + c] = Math.round(bmp[at(x, row) + c] * (1 - w) + sea[c] * w);
    }
  }
}

const SOURCES = { region: terra, cape: aerial, pad: aerial };
const work = await mkdtemp(join(tmpdir(), 'launch-ground-'));
try {
  await Promise.all(Object.entries(LAUNCH_GROUND).map(async ([name, { bounds, size, path }]) => {
    const res = await fetch(SOURCES[name](bounds, size));
    if (!res.ok || !/^image/.test(res.headers.get('content-type'))) throw new Error(`${name}: HTTP ${res.status}`);
    const source = join(work, `${name}.img`), bmpPath = join(work, `${name}.bmp`), target = join(ROOT, path);
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
    resizeToBmp(source, bmpPath, size, size);
    if (SOURCES[name] === aerial) {
      const bmp = await readFile(bmpPath);
      fillSea(bmp, size);
      await writeFile(bmpPath, bmp);
    }
    await mkdir(dirname(target), { recursive: true });
    encodeJpeg(bmpPath, target, 86);
    console.log(`ok    ${path} (${((await stat(target)).size / 1e6).toFixed(1)} MB)`);
  }));
} finally {
  await rm(work, { recursive: true, force: true });
}
