// Fetches the ground under the launches and the landing in the guided tours: for
// each place three pictures, each sharper and smaller than the last, written into
// textures/launch/. Dev tool only: the app itself never touches the network. Needs
// Windows (see lib/windows-image.mjs).
// Usage: node scripts/fetch-launch-ground.mjs [name ...]   (region, cape, pad, pad39b, california, ...: all unless named)
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';
import { EDWARDS, PAD_39B, PAD_41 } from '../src/astro/launchSite.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
const box = ({ west, south, east, north }) => [west, south, east, north].join(',');
/** A satellite's picture of one day in true colour, clouds and all, from NASA's GIBS. */
const satellite = (layer, day) => (bounds, size) => 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1'
  + `&LAYERS=${layer}&SRS=EPSG:4326&BBOX=${box(bounds)}&WIDTH=${size}&HEIGHT=${size}&FORMAT=image/jpeg&TIME=${day}`;
const terra = (day) => satellite('MODIS_Terra_CorrectedReflectance_TrueColor', day);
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

// The aerial pictures leave out Edwards, a military base: there it is Sentinel-2's, sharp to ten metres.
const desert = satellite('HLS_S30_Nadir_BRDF_Adjusted_Reflectance', '2021-05-03');
const PICTURES = [
  [PAD_41.ground.region, terra('2019-09-21')], // a September morning with small clouds over Florida and none over the Cape
  [PAD_41.ground.around, aerial],
  [PAD_41.ground.near, aerial],
  [PAD_39B.ground.near, aerial],
  [EDWARDS.ground.region, terra('2021-04-29')], // clear from the coast inland
  [EDWARDS.ground.around, desert],
  [EDWARDS.ground.near, desert],
];

const named = process.argv.slice(2);
const wanted = PICTURES.filter(([{ path }]) => !named.length || named.includes(path.slice('launch/'.length, -'.jpg'.length)));
const work = await mkdtemp(join(tmpdir(), 'launch-ground-'));
try {
  await Promise.all(wanted.map(async ([{ bounds, size, path }, source]) => {
    const name = path.slice('launch/'.length, -'.jpg'.length);
    const res = await fetch(source(bounds, size));
    if (!res.ok || !/^image/.test(res.headers.get('content-type'))) throw new Error(`${name}: HTTP ${res.status}`);
    const picture = join(work, `${name}.img`), bmpPath = join(work, `${name}.bmp`), target = join(ROOT, path);
    await writeFile(picture, Buffer.from(await res.arrayBuffer()));
    resizeToBmp(picture, bmpPath, size, size);
    if (source === aerial) {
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
