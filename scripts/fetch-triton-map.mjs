// Builds Triton's surface map from NASA's Voyager 2 colour map (PIA18668, 4 MB):
// downloads it, removes the grid lines drawn on it, greys the parts never imaged,
// and writes textures/2k/2k_triton.jpg and textures/8k/8k_triton.jpg. Dev tool
// only: the app itself never touches the network. Needs Windows (see
// lib/windows-image.mjs).
// Usage: node scripts/fetch-triton-map.mjs [path/to/PIA18668.jpg]
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';

const SOURCE_URL = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia18/pia18668/PIA18668.jpg';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
// The size the repairs are made at.
const WIDTH = 8192;
const HEIGHT = 4096;

const BLACK = 14; // no channel brighter than this: never imaged
const NO_DATA = [58, 57, 60]; // a flat grey, clearly not terrain (B, G, R)

/** Repairs a bottom-up 24-bit BMP of the map in place. */
function repair(bmp) {
  const start = bmp.readUInt32LE(10);
  const stride = (WIDTH * 3 + 3) & ~3;
  const at = (x, y) => start + (HEIGHT - 1 - y) * stride + x * 3; // y counted from the top

  /** Redraws the pixels between `from` and `to` (excluded) as a blend of those two. */
  const bridge = (from, to, pixel) => {
    for (let i = from + 1; i < to; i++) {
      const w = (i - from) / (to - from);
      for (let c = 0; c < 3; c++) {
        const a = bmp[pixel(from) + c];
        bmp[pixel(i) + c] = Math.round(a + w * (bmp[pixel(to) + c] - a));
      }
    }
  };
  // Grid lines every 30°: first the meridians, then the parallels.
  for (let k = 1; k < 12; k++) {
    const x = Math.round((k * WIDTH) / 12);
    for (let y = 0; y < HEIGHT; y++) bridge(x - 4, x + 4, (i) => at(i, y));
  }
  for (let k = 1; k < 6; k++) {
    const y = Math.round((k * HEIGHT) / 6);
    for (let x = 0; x < WIDTH; x++) bridge(y - 4, y + 4, (i) => at(x, i));
  }
  // The unimaged north is black. No terrain up there is that dark.
  for (let y = 0; y < HEIGHT * 0.6; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (Math.max(bmp[at(x, y)], bmp[at(x, y) + 1], bmp[at(x, y) + 2]) <= BLACK) bmp.set(NO_DATA, at(x, y));
    }
  }
}

const work = await mkdtemp(join(tmpdir(), 'triton-'));
try {
  let source = process.argv[2];
  if (!source) {
    console.log(`downloading ${SOURCE_URL}`);
    const res = await fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    source = join(work, 'PIA18668.jpg');
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
  }
  const full = join(work, 'full.bmp');
  resizeToBmp(resolve(source), full, WIDTH, HEIGHT);
  const bmp = await readFile(full);
  repair(bmp);
  await writeFile(full, bmp);
  for (const [dir, name, width] of [['2k', '2k_triton', 2048], ['8k', '8k_triton', 8192]]) {
    const bmpPath = join(work, `${name}.bmp`);
    const target = join(ROOT, dir, `${name}.jpg`);
    resizeToBmp(full, bmpPath, width, width / 2);
    await mkdir(dirname(target), { recursive: true });
    encodeJpeg(bmpPath, target);
    console.log(`ok    ${dir}/${name}.jpg (${((await stat(target)).size / 1e6).toFixed(1)} MB)`);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
