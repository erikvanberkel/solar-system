// Builds the surface maps of Pluto and Charon from NASA's New Horizons global
// maps: Pluto's enhanced colour map (PIA11707, 1.4 MB) and Charon's (PIA19866,
// 1.2 MB). Downloads them, fills the south that was in winter darkness during the
// flyby and never imaged, and writes textures/2k/2k_pluto.jpg,
// textures/8k/4k_pluto.jpg, textures/2k/2k_charon.jpg and textures/8k/4k_charon.jpg.
// Dev tool only: the app itself never touches the network. Needs Windows (see
// lib/windows-image.mjs).
// Usage: node scripts/fetch-pluto-maps.mjs
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';

const PHOTOJOURNAL = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
const WIDTH = 4096; // the size the repairs are made at
const HEIGHT = 2048;
const BLACK = 14; // no channel brighter than this: never imaged
const EDGE_SKIP = 8; // the imaged edge is darker for a few rows: skipped, ...
const EDGE_ROWS = 16; // ... and these rows above them set the colour carried south
const OVERLAP = 6; // rows of the imaged edge the fill fades in over
const BLEND_ROWS = 120; // rows over which that colour turns into the even tone of the south
const BLUR = 40; // half-width, in pixels, of the sideways smoothing of the edge colour

const MAPS = [
  {
    // Enhanced colour; longitude 0 at the left edge, so it is turned half way round.
    // The imaged edge lies near 30°S all round but for one blurred strip, crossed
    // by a black seam, that reaches 40°S: everything south of 30°S is filled.
    name: 'pluto', url: `${PHOTOJOURNAL}/pia11/pia11707/PIA11707.jpg`, turn: true, tint: [1, 1, 1], southOfDeg: -30,
  },
  {
    // Black and white, Charon's grey; longitude 0 (facing Pluto) already in the middle.
    name: 'charon', url: `${PHOTOJOURNAL}/pia19/pia19866/PIA19866.jpg`, turn: false, tint: [1.0, 0.97, 0.94],
  },
];

/**
 * Repairs a bottom-up 24-bit BMP of a map in place: turns it half way round if
 * asked, tints it, and fills the never-imaged south (black) with the colour at
 * its edge, smoothed sideways and blending into one even tone further south.
 * Given `southOfDeg`, everything south of that latitude is filled too.
 */
function repair(bmp, { turn, tint, southOfDeg = -90 }) {
  const start = bmp.readUInt32LE(10);
  const stride = (WIDTH * 3 + 3) & ~3;
  const at = (x, y) => start + (HEIGHT - 1 - y) * stride + x * 3; // y counted from the top
  const get = (x, y) => [bmp[at(x, y)], bmp[at(x, y) + 1], bmp[at(x, y) + 2]]; // B, G, R
  const put = (x, y, p) => p.forEach((v, c) => { bmp[at(x, y) + c] = Math.max(0, Math.min(255, Math.round(v))); });

  const row = Buffer.alloc(WIDTH * 3);
  for (let y = 0; y < HEIGHT; y++) {
    bmp.copy(row, 0, at(0, y), at(0, y) + WIDTH * 3);
    for (let x = 0; x < WIDTH; x++) {
      const from = ((turn ? x + WIDTH / 2 : x) % WIDTH) * 3;
      const p = [row[from], row[from + 1], row[from + 2]];
      const black = Math.max(...p) <= BLACK;
      put(x, y, black ? [0, 0, 0] : [p[0] * tint[2], p[1] * tint[1], p[2] * tint[0]]);
    }
  }

  // Each column's imaged edge: the lowest row above the black that fills the south.
  const isBlack = (x, y) => Math.max(...get(x, y)) <= BLACK;
  const southRow = Math.round(((90 - southOfDeg) / 180) * HEIGHT);
  const edge = new Int32Array(WIDTH);
  for (let x = 0; x < WIDTH; x++) {
    let y = Math.min(HEIGHT - 1, southRow);
    while (y > HEIGHT / 2 && isBlack(x, y)) y--;
    // Step over a ragged black seam just inside the edge.
    let k = y;
    while (k > y - 24 && k > HEIGHT / 2) if (isBlack(x, --k)) y = k - 1;
    edge[x] = y;
  }

  const edgeColour = Array.from(edge, (y, x) => {
    const sum = [0, 0, 0];
    for (let i = 1; i <= EDGE_ROWS; i++) get(x, y - EDGE_SKIP - i).forEach((v, c) => { sum[c] += v / EDGE_ROWS; });
    return sum;
  });
  const even = [0, 1, 2].map((c) => edgeColour.reduce((s, p) => s + p[c], 0) / WIDTH);
  for (let x = 0; x < WIDTH; x++) {
    const smooth = [0, 0, 0];
    for (let dx = -BLUR; dx <= BLUR; dx++) edgeColour[(x + dx + WIDTH) % WIDTH].forEach((v, c) => { smooth[c] += v / (2 * BLUR + 1); });
    const from = edge[x] - OVERLAP;
    for (let y = from; y < HEIGHT; y++) {
      const w = Math.min(1, (y - from) / BLEND_ROWS);
      const fill = smooth.map((v, c) => v + w * w * (3 - 2 * w) * (even[c] - v));
      // Over the first rows, fade in from the imaged edge.
      const keep = Math.max(0, 1 - (y - from) / OVERLAP);
      put(x, y, fill.map((v, c) => keep * get(x, y)[c] + (1 - keep) * v));
    }
  }
}

const work = await mkdtemp(join(tmpdir(), 'pluto-'));
try {
  for (const map of MAPS) {
    console.log(`downloading ${map.url}`);
    const res = await fetch(map.url, { headers: { 'User-Agent': 'solar-system-sim' } });
    if (!res.ok) throw new Error(`${map.name}: HTTP ${res.status}`);
    const source = join(work, `${map.name}.jpg`);
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
    const full = join(work, `${map.name}.bmp`);
    resizeToBmp(source, full, WIDTH, HEIGHT);
    const bmp = await readFile(full);
    repair(bmp, map);
    await writeFile(full, bmp);
    for (const [dir, prefix, width] of [['2k', '2k', 2048], ['8k', '4k', 4096]]) {
      const bmpPath = join(work, `${map.name}-${width}.bmp`);
      const target = join(ROOT, dir, `${prefix}_${map.name}.jpg`);
      resizeToBmp(full, bmpPath, width, width / 2);
      await mkdir(dirname(target), { recursive: true });
      encodeJpeg(bmpPath, target, 90);
      console.log(`ok    ${dir}/${prefix}_${map.name}.jpg (${((await stat(target)).size / 1e6).toFixed(1)} MB)`);
    }
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
