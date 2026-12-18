// Builds the relief (normal) maps of the Moon, Mars and Mercury from their
// measured heights: downloads each elevation grid once into .cache/relief/,
// works out the slope of the ground at every point, and writes
// textures/2k/2k_<id>_normal.jpg and textures/8k/4k_<id>_normal.jpg.
//   Moon: LRO LOLA gridded heights, 16 points per degree (33 MB).
//   Mars: MGS MOLA gridded heights, 16 points per degree (33 MB).
//   Mercury: USGS's MESSENGER global elevation model, 64 points per degree (530 MB).
// Dev tool only: the app itself never touches the network. Needs Windows (see
// lib/windows-image.mjs).
// Usage: node scripts/fetch-relief-maps.mjs [moon] [mars] [mercury]
import { existsSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg } from './lib/windows-image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.cache', 'relief');
const PDS = 'https://pds-geosciences.wustl.edu';

// The slopes are drawn this many times steeper than they are, or most of the
// ground would be too gentle to store in eight bits. The app scales them back
// (`relief` in src/data/bodies.js).
export const STEEPER = 4;

// Each grid runs from 90° N down, in rows of whole metres above the body's
// mean sphere times `metres`. `firstLonE` is the longitude of its left edge;
// the app's maps have 180° W there.
const SOURCES = {
  moon: {
    url: `${PDS}/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_16.img`,
    file: 'moon_ldem_16.img', width: 5760, height: 2880, littleEndian: true, metres: 0.5, firstLonE: 0, radiusKm: 1737.4,
  },
  mars: {
    url: `${PDS}/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img`,
    file: 'mars_megt16.img', width: 5760, height: 2880, littleEndian: false, metres: 1, firstLonE: 0, radiusKm: 3396,
  },
  mercury: {
    url: 'https://planetarymaps.usgs.gov/mosaic/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif',
    file: 'mercury_dem.tif', tiff: true, metres: 0.5, firstLonE: 0, radiusKm: 2439.4,
  },
};

const OUTPUTS = [
  { width: 2048, height: 1024, path: (id) => join(ROOT, 'textures', '2k', `2k_${id}_normal.jpg`) },
  { width: 4096, height: 2048, path: (id) => join(ROOT, 'textures', '8k', `4k_${id}_normal.jpg`) },
];

async function download(url, path) {
  if (existsSync(path)) return;
  console.log(`downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await writeFile(path, res.body);
}

/** A plain grid of 16-bit heights. */
async function readGrid({ file, width, height, littleEndian }) {
  const bytes = await readFile(join(CACHE, file));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(2 * i, littleEndian);
  return { data: out, width, height };
}

/**
 * An uncompressed 16-bit TIFF, in strips or tiles, shrunk on the way in by
 * whole steps (averaging `step` × `step` points) so that it need not be held
 * in memory whole. Points without a height (below -30 km) are left out of the averages.
 */
function readTiff({ file }, step) {
  const path = join(CACHE, file);
  const fd = openSync(path, 'r');
  const read = (offset, length) => {
    const b = Buffer.alloc(length);
    readSync(fd, b, 0, length, offset);
    return b;
  };
  const head = read(0, 8);
  const le = head.toString('latin1', 0, 2) === 'II';
  const u16 = (b, o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
  const u32 = (b, o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  if (u16(head, 2) !== 42) throw new Error('not a plain TIFF');
  const ifdAt = u32(head, 4);
  const count = u16(read(ifdAt, 2), 0);
  const ifd = read(ifdAt + 2, count * 12);
  const tags = {};
  for (let i = 0; i < count; i++) {
    const o = i * 12;
    const type = u16(ifd, o + 2), n = u32(ifd, o + 4);
    const size = { 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 }[type] ?? 1;
    const at = n * size <= 4 ? null : u32(ifd, o + 8);
    const b = at === null ? ifd.subarray(o + 8, o + 12) : read(at, n * size);
    const values = [];
    for (let k = 0; k < n && (type === 3 || type === 4); k++) values.push(type === 3 ? u16(b, 2 * k) : u32(b, 4 * k));
    tags[u16(ifd, o)] = values;
  }
  const width = tags[256][0], height = tags[257][0];
  if (tags[259][0] !== 1 || tags[258][0] !== 16) throw new Error('expected an uncompressed 16-bit TIFF');
  const tiled = !!tags[322];
  const blockW = tiled ? tags[322][0] : width;
  const blockH = tiled ? tags[323][0] : tags[278][0];
  const offsets = tiled ? tags[324] : tags[273];
  const across = Math.ceil(width / blockW);
  const W = Math.floor(width / step), H = Math.floor(height / step);
  const sum = new Float64Array(W * H), n = new Uint16Array(W * H);
  offsets.forEach((offset, index) => {
    const x0 = (index % across) * blockW, y0 = Math.floor(index / across) * blockH;
    const rows = Math.min(blockH, height - y0);
    const b = read(offset, blockW * rows * 2);
    for (let y = 0; y < rows; y++) {
      const Y = Math.floor((y0 + y) / step);
      if (Y >= H) break;
      for (let x = 0; x < blockW && x0 + x < width; x++) {
        const X = Math.floor((x0 + x) / step);
        if (X >= W) break;
        const v = le ? b.readInt16LE(2 * (y * blockW + x)) : b.readInt16BE(2 * (y * blockW + x));
        if (v < -30000) continue;
        sum[Y * W + X] += v;
        n[Y * W + X]++;
      }
    }
  });
  closeSync(fd);
  const data = new Float32Array(W * H);
  for (let i = 0; i < data.length; i++) data[i] = n[i] ? sum[i] / n[i] : 0;
  return { data, width: W, height: H };
}

/** Shrinks a grid to width × height, each new point the average of the area it covers; columns wrap round. */
function shrink({ data, width, height }, W, H) {
  const pass = (src, n, m, stride, N) => {
    // n points per line become N; m lines.
    const out = new Float32Array(N * m);
    const f = n / N;
    for (let line = 0; line < m; line++) {
      for (let X = 0; X < N; X++) {
        const a = X * f, b = (X + 1) * f;
        let total = 0;
        for (let x = Math.floor(a); x < Math.ceil(b); x++) {
          const w = Math.min(b, x + 1) - Math.max(a, x);
          total += w * (stride === 1 ? src[line * n + x] : src[x * m + line]);
        }
        if (stride === 1) out[line * N + X] = total / f;
        else out[X * m + line] = total / f;
      }
    }
    return out;
  };
  const wide = pass(data, width, height, 1, W); // W × height
  return { data: pass(wide, height, W, 2, H), width: W, height: H }; // W × H
}

/** The grid turned so that its left edge is at 180° W. */
function fromDateLine({ data, width, height }, firstLonE) {
  const shift = Math.round((((-180 - firstLonE) % 360 + 360) % 360) / 360 * width);
  if (shift === 0) return { data, width, height };
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = data[y * width + ((x + shift) % width)];
  return { data: out, width, height };
}

/** The slope of the ground as a tangent-space normal map: red east, green north, blue up; 24-bit BMP bytes. */
function normalMapBmp({ data, width, height }, metres, radiusKm) {
  const rowBytes = width * 3; // widths here are multiples of 4: no padding
  const bmp = Buffer.alloc(54 + rowBytes * height);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  const northM = (Math.PI * radiusKm * 1000) / height;
  const byte = (v) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * v)));
  for (let y = 0; y < height; y++) {
    const lat = (0.5 - (y + 0.5) / height) * Math.PI;
    // Toward a pole the points crowd together: there the slope is taken over more of them.
    const reach = Math.min(width / 8, Math.max(1, Math.round(1 / Math.max(Math.cos(lat), 1e-3))));
    const eastM = ((2 * Math.PI * radiusKm * 1000) / width) * Math.cos(lat) * reach;
    const up = Math.max(0, y - 1), down = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const e = data[y * width + ((x + reach) % width)], w = data[y * width + ((x - reach + width) % width)];
      const dEast = (STEEPER * metres * (e - w)) / (2 * eastM);
      const dNorth = (STEEPER * metres * (data[up * width + x] - data[down * width + x])) / ((down - up) * northM);
      const l = Math.hypot(dEast, dNorth, 1);
      const o = 54 + (height - 1 - y) * rowBytes + x * 3; // rows bottom-up, blue first
      bmp[o] = byte(1 / l);
      bmp[o + 1] = byte(-dNorth / l);
      bmp[o + 2] = byte(-dEast / l);
    }
  }
  return bmp;
}

await mkdir(CACHE, { recursive: true });
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SOURCES);
for (const id of wanted) {
  const source = SOURCES[id];
  if (!source) throw new Error(`no such body: ${id}`);
  await download(source.url, join(CACHE, source.file));
  console.log(`${id}: reading ${source.file} (${Math.round(statSync(join(CACHE, source.file)).size / 1e6)} MB)`);
  const grid = fromDateLine(source.tiff ? readTiff(source, 4) : await readGrid(source), source.firstLonE);
  for (const out of OUTPUTS) {
    const bmpPath = join(CACHE, `${id}-${out.width}.bmp`);
    await writeFile(bmpPath, normalMapBmp(shrink(grid, out.width, out.height), source.metres, source.radiusKm));
    encodeJpeg(bmpPath, out.path(id), 93);
    await rm(bmpPath);
    console.log(`  wrote ${out.path(id)}`);
  }
}
