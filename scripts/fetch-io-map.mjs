// Builds Io's surface map from NASA 3D Resources' global colour map
// ("Jupiter - Io (A)", 0.7 MB): downloads it, fills the unmapped patches at the
// poles and writes textures/2k/1k_io.jpg. Dev tool only: the app itself never
// touches the network. Needs Windows (see lib/windows-image.mjs).
// Usage: node scripts/fetch-io-map.mjs [path/to/map.jpg]
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';

const SOURCE_URL = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/Jupiter%20-%20Io%20(A)/Jupiter%20-%20Io%20(A).jpg';
const TARGET = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures', '2k', '1k_io.jpg');
const WIDTH = 1440;
const HEIGHT = 720;

const BLACK = 24; // no channel brighter than this: nothing was mapped here
const MARGIN = 3; // rows of ragged edge replaced along with the hole
const BLUR = 24; // half-width, in pixels, of the smoothing across filled columns

/**
 * Fills the black holes along the top and bottom of a bottom-up 24-bit BMP by
 * carrying the nearest mapped colour toward the pole, smoothed sideways so that
 * it does not streak.
 */
function fillPoles(bmp) {
  const start = bmp.readUInt32LE(10);
  const stride = (WIDTH * 3 + 3) & ~3;
  const at = (x, y) => start + y * stride + x * 3;
  const empty = (x, y) => Math.max(bmp[at(x, y)], bmp[at(x, y) + 1], bmp[at(x, y) + 2]) <= BLACK;
  for (const [edge, step] of [[0, 1], [HEIGHT - 1, -1]]) {
    const depth = new Int32Array(WIDTH); // rows to fill in each column, counted from the edge
    for (let x = 0; x < WIDTH; x++) {
      // Down to the last empty pixel near the pole: some holes sit just clear of the edge.
      let n = 0;
      for (let i = 0; i < HEIGHT / 8; i++) if (empty(x, edge + step * i)) n = i + 1;
      depth[x] = n ? n + MARGIN : 0;
    }
    const source = Array.from(depth, (n, x) => [0, 1, 2].map((c) => bmp[at(x, edge + step * n) + c]));
    for (let x = 0; x < WIDTH; x++) {
      if (!depth[x]) continue;
      const smooth = [0, 0, 0];
      for (let dx = -BLUR; dx <= BLUR; dx++) {
        const from = source[(x + dx + WIDTH) % WIDTH];
        for (let c = 0; c < 3; c++) smooth[c] += from[c] / (2 * BLUR + 1);
      }
      for (let i = 0; i < depth[x]; i++) {
        // From the mapped colour at the boundary to the smoothed one further in.
        const w = Math.min(1, (depth[x] - i) / 12);
        for (let c = 0; c < 3; c++) {
          bmp[at(x, edge + step * i) + c] = Math.round(source[x][c] + w * (smooth[c] - source[x][c]));
        }
      }
    }
  }
}

const work = await mkdtemp(join(tmpdir(), 'io-'));
try {
  let source = process.argv[2];
  if (!source) {
    console.log(`downloading ${SOURCE_URL}`);
    const res = await fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    source = join(work, 'io.jpg');
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
  }
  const bmpPath = join(work, 'io.bmp');
  resizeToBmp(resolve(source), bmpPath, WIDTH, HEIGHT);
  const bmp = await readFile(bmpPath);
  fillPoles(bmp);
  await writeFile(bmpPath, bmp);
  await mkdir(dirname(TARGET), { recursive: true });
  encodeJpeg(bmpPath, TARGET, 92);
  console.log(`ok    2k/1k_io.jpg (${((await stat(TARGET)).size / 1e6).toFixed(1)} MB)`);
} finally {
  await rm(work, { recursive: true, force: true });
}
