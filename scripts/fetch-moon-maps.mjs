// Builds the surface maps of fifteen moons from NASA 3D Resources' global maps
// (https://github.com/nasa/NASA-3D-Resources, "Images and Textures"): downloads
// each once into .cache/moon-maps/, mends the lines, seams and stray marks of
// the source, fills what was never imaged, and writes textures/2k/1k_<id>.jpg.
// Dev tool only: the app itself never touches the network. Needs Windows (see
// lib/windows-image.mjs).
// Usage: node scripts/fetch-moon-maps.mjs
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';

const REPO = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.cache', 'moon-maps');
const WIDTH = 1440; // every source's size, kept
const HEIGHT = 720;

// Every source is grey, 1440 × 720, in its folder as "<folder>.jpg", north up.
// Checked against the named features below, every one already has longitude 0
// (facing the planet) in the middle and east to the right, so `turn` (degrees,
// east) is 0 throughout. `patches` are boxes [x0, y0, x1, y1) of stray marks,
// redrawn from the rows above and below (at the top, from the row below);
// `seams` are where two sheets of the source meet: the first row (or column)
// of the second sheet, and for a column the rows it runs between.
const MAPS = [
  // Stickney (1° N, 49° W), with Limtoc inside it. Two sheets meet at 140° E,
  // between 50° N and S.
  { id: 'phobos', folder: 'Mars - Phobos', turn: 0, seams: [{ column: 1280, from: 160, to: 560 }] },
  // Voltaire and Swift, just north of the equator near 0°. The sheets meet at
  // 50° N and S and, between those, at 110° W and 10° W; a black corner at the
  // top right and a cut-off label ("18") at the right edge.
  {
    id: 'deimos', folder: 'Mars - Deimos', turn: 0,
    patches: [[1404, 0, 1440, 12], [1428, 342, 1440, 364]],
    seams: [{ row: 160 }, { row: 560 }, { column: 280, from: 160, to: 560 }, { column: 680, from: 160, to: 560 }],
  },
  // Tyre (34° N, 147° W) and Callanish (17° S, 335° W), both dark.
  { id: 'europa', folder: 'Jupiter - Europa', turn: 0 },
  // The rayed craters Tros (11° N, 27° W) and Osiris (38° S, 166° W).
  { id: 'ganymede', folder: 'Jupiter - Ganymede', turn: 0 },
  // The ringed basins Valhalla (15° N, 56° W) and Asgard (32° N, 140° W).
  { id: 'callisto', folder: 'Jupiter - Callisto', turn: 0 },
  // Herschel (1° S, 112° W), on the leading side.
  { id: 'mimas', folder: 'Saturn - Mimas', turn: 0 },
  // Odysseus (33° N, 129° W).
  { id: 'tethys', folder: 'Saturn - Tethys', turn: 0 },
  // Aeneas (26° N, 47° W) and Dido (23° S, 18° W). The sheets meet at 57° N and
  // S, with a black wedge where the southern seam reaches the map's edges.
  {
    id: 'dione', folder: 'Saturn - Dione', turn: 0,
    patches: [[1428, 588, 1440, 592], [0, 588, 24, 592]],
    seams: [{ row: 132 }, { row: 588 }],
  },
  // Wispy streaks on the trailing side (270° W). No named feature can be made
  // out, so it is taken to be drawn like the rest of the set.
  { id: 'rhea', folder: 'Saturn - Rhea', turn: 0 },
  // The dark half centred on the leading side (90° W), left of the middle. Its
  // mirror image would show that too; taken to be drawn like the rest of the set.
  { id: 'iapetus', folder: 'Saturn - Iapetus', turn: 0 },
  // Uranus's five moons. Voyager 2 saw only their southern halves: the black
  // north is filled. These moons go round Uranus, and turn, clockwise seen from
  // their IAU north pole. The app turns a moon about the pole of its orbit
  // (orbitNormal in src/astro/moonOrbits.js: seen from it, the moon goes round
  // counter-clockwise) and puts that pole at the top of the map. For these it
  // is the IAU south pole, so their maps are turned over: south up, east to the
  // left in IAU terms, longitude 0 still in the middle. Positions east longitude.
  // Inverness Corona (67° S, 326° E), Verona Rupes (18° S, 348° E), and Arden
  // (29° S, 74° E) on the leading side.
  { id: 'miranda', folder: 'Uranus - Miranda', turn: 0, unseenNorth: true, turnOver: true },
  // Kachina Chasmata (34° S, 246° E) and the crater Laica (21° S, 30° E).
  { id: 'ariel', folder: 'Uranus - Ariel', turn: 0, unseenNorth: true, turnOver: true },
  // The bright ring Wunda (8° S, 274° E) and Vuver (5° S, 312° E).
  { id: 'umbriel', folder: 'Uranus - Umbriel', turn: 0, unseenNorth: true, turnOver: true },
  // Ursula (12° S, 45° E) and Messina Chasmata (33° S, 335° E).
  { id: 'titania', folder: 'Uranus - Titania', turn: 0, unseenNorth: true, turnOver: true },
  // The dark-floored craters Hamlet (46° S, 44° E) and Othello (66° S, 43° E).
  { id: 'oberon', folder: 'Uranus - Oberon', turn: 0, unseenNorth: true, turnOver: true },
];

const EDGE_SEAM = 3; // columns either side of longitude 180°, where the source's edges meet
const SEAM_FADE = 12; // lines over which a seam's step is evened out, either side
const SEAM_BLUR = 30; // half-width, in pixels, of the smoothing of that step along the seam

const BLACK = 14; // no channel brighter than this: never imaged
const RAGGED = 24; // rows below the edge searched for black specks to step over
const SPREAD = 8; // columns either side the edge is evened over
const MARGIN = 6; // rows of the darkened rim of the imaged part filled with the rest
const EDGE_SKIP = 4; // the imaged edge is distorted for a few rows: skipped, ...
const EDGE_ROWS = 8; // ... and these rows below them set the grey carried north
const OVERLAP = 6; // rows of the imaged edge the fill fades in over
const BLEND_ROWS = 48; // rows over which that grey turns into the even tone of the north
const BLUR = 24; // half-width, in pixels, of the sideways smoothing of the edge grey

/** The source map: downloaded once, then kept in .cache/moon-maps/. */
async function sourceFile({ id, folder }) {
  const file = join(CACHE, `${id}.jpg`);
  if (existsSync(file)) return file;
  const name = encodeURIComponent(folder);
  const url = `${REPO}/${name}/${name}.jpg`;
  console.log(`downloading ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': 'solar-system-sim' } });
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/** Redraws the pixels strictly between a and b, steps along a line, as a blend of those two. */
function bridge(grey, a, b, at) {
  for (let i = a + 1; i < b; i++) grey[at(i)] = grey[at(a)] + ((i - a) / (b - a)) * (grey[at(b)] - grey[at(a)]);
}

/**
 * Evens out the step where two sheets of the source meet, between lines r - 1
 * and r: the step, smoothed along the seam, is split between the two sides and
 * faded out over SEAM_FADE lines, and the lines at the join are redrawn as a
 * blend. at(i, j) is the pixel i along the seam (from `from` to `to`) and j
 * across it.
 */
function mendSeam(grey, r, from, to, at) {
  const side = (i, a, b) => {
    let sum = 0;
    for (let j = a; j < b; j++) sum += grey[at(i, j)];
    return sum / (b - a);
  };
  const step = [];
  for (let i = from; i < to; i++) step.push(side(i, r + 2, r + 8) - side(i, r - 8, r - 2));
  for (let i = from; i < to; i++) {
    let d = 0;
    for (let k = -SEAM_BLUR; k <= SEAM_BLUR; k++) d += step[Math.min(to - from - 1, Math.max(0, i - from + k))] / (2 * SEAM_BLUR + 1);
    for (let j = r - SEAM_FADE; j < r + SEAM_FADE; j++) {
      const w = 0.5 * (1 - (j < r ? r - 1 - j : j - r) / SEAM_FADE);
      grey[at(i, j)] += j < r ? w * d : -w * d;
    }
    bridge(grey, r - 3, r + 2, (j) => at(i, j));
  }
}

/**
 * Fills the black (never imaged) north with the grey at the edge of the imaged
 * part, smoothed sideways and blending into one even tone further north, as
 * fetch-pluto-maps.mjs fills Pluto's south. Returns the share of the map filled.
 */
function fillNorth(grey) {
  const black = (x, y) => grey[y * WIDTH + x] <= BLACK;
  const first = new Int32Array(WIDTH); // each column's first imaged row
  for (let x = 0; x < WIDTH; x++) {
    let y = 0;
    while (y < HEIGHT - 1 && black(x, y)) y++;
    // Step over black specks just inside the edge, as far as they run.
    for (let k = y; k < Math.min(HEIGHT - 1, y + RAGGED); k++) if (black(x, k)) y = k + 1;
    first[x] = y;
  }
  // A smooth edge, never north of any column's own: the furthest south within
  // SPREAD columns, averaged over as many. The darkened rim of the imaged part
  // is filled too.
  const deepest = Array.from(first, (_, x) => {
    let y = 0;
    for (let dx = -SPREAD; dx <= SPREAD; dx++) y = Math.max(y, first[(x + dx + WIDTH) % WIDTH]);
    return y;
  });
  const edge = Int32Array.from(deepest, (_, x) => {
    let sum = 0;
    for (let dx = -SPREAD; dx <= SPREAD; dx++) sum += deepest[(x + dx + WIDTH) % WIDTH];
    return Math.min(HEIGHT - 1, Math.ceil(sum / (2 * SPREAD + 1)) + MARGIN);
  });
  const edgeGrey = Array.from(edge, (y, x) => {
    let sum = 0;
    for (let i = 0; i < EDGE_ROWS; i++) sum += grey[Math.min(HEIGHT - 1, y + EDGE_SKIP + i) * WIDTH + x] / EDGE_ROWS;
    return sum;
  });
  const even = edgeGrey.reduce((s, v) => s + v, 0) / WIDTH;
  for (let x = 0; x < WIDTH; x++) {
    let smooth = 0;
    for (let dx = -BLUR; dx <= BLUR; dx++) smooth += edgeGrey[(x + dx + WIDTH) % WIDTH] / (2 * BLUR + 1);
    const to = edge[x] + OVERLAP;
    for (let y = 0; y < Math.min(HEIGHT, to); y++) {
      const w = Math.min(1, (to - y) / BLEND_ROWS);
      const fill = smooth + w * w * (3 - 2 * w) * (even - smooth);
      // Over the first rows, fade in from the imaged edge.
      const keep = Math.max(0, 1 - (to - y) / OVERLAP);
      grey[y * WIDTH + x] = keep * grey[y * WIDTH + x] + (1 - keep) * fill;
    }
  }
  return edge.reduce((s, y) => s + y, 0) / (WIDTH * HEIGHT);
}

/** Mends a map's grey levels in place; returns the share of the map filled. */
function mend(grey, map) {
  // The top and bottom rows are drawn as lines: each takes its neighbour's grey.
  grey.copyWithin(0, WIDTH, 2 * WIDTH);
  grey.copyWithin((HEIGHT - 1) * WIDTH, (HEIGHT - 2) * WIDTH, (HEIGHT - 1) * WIDTH);
  for (const [x0, y0, x1, y1] of map.patches ?? []) {
    for (let x = x0; x < x1; x++) {
      const at = (y) => y * WIDTH + x;
      if (y0 === 0) for (let y = 0; y < y1; y++) grey[at(y)] = grey[at(y1)];
      else bridge(grey, y0 - 1, y1, at);
    }
  }
  for (const seam of map.seams ?? []) {
    if (seam.row !== undefined) mendSeam(grey, seam.row, 0, WIDTH, (i, j) => j * WIDTH + i);
    else mendSeam(grey, seam.column, seam.from, seam.to, (i, j) => i * WIDTH + j);
  }
  // The source's edges meet at longitude 180°, its last columns drawn as a line.
  for (let y = 0; y < HEIGHT; y++) bridge(grey, WIDTH - 1 - EDGE_SEAM, WIDTH + EDGE_SEAM, (i) => y * WIDTH + (i % WIDTH));
  return map.unseenNorth ? fillNorth(grey) : 0;
}

const work = await mkdtemp(join(tmpdir(), 'moon-maps-'));
try {
  for (const map of MAPS) {
    const bmpPath = join(work, `${map.id}.bmp`);
    resizeToBmp(await sourceFile(map), bmpPath, WIDTH, HEIGHT);
    const bmp = await readFile(bmpPath);
    const start = bmp.readUInt32LE(10);
    const stride = (WIDTH * 3 + 3) & ~3;
    const at = (x, y) => start + (HEIGHT - 1 - y) * stride + x * 3; // y counted from the top
    const grey = new Float32Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) grey[y * WIDTH + x] = (bmp[at(x, y)] + bmp[at(x, y) + 1] + bmp[at(x, y) + 2]) / 3;
    }
    const filled = mend(grey, map);
    const shift = Math.round((map.turn / 360) * WIDTH);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const [sx, sy] = map.turnOver ? [WIDTH - 1 - x, HEIGHT - 1 - y] : [x, y];
        const v = Math.max(0, Math.min(255, Math.round(grey[sy * WIDTH + ((sx - shift + WIDTH) % WIDTH)])));
        bmp.fill(v, at(x, y), at(x, y) + 3);
      }
    }
    await writeFile(bmpPath, bmp);
    const target = join(ROOT, 'textures', '2k', `1k_${map.id}.jpg`);
    await mkdir(dirname(target), { recursive: true });
    encodeJpeg(bmpPath, target, 85);
    const note = filled ? `, ${Math.round(100 * filled)}% filled` : '';
    console.log(`ok    2k/1k_${map.id}.jpg (${Math.round((await stat(target)).size / 1e3)} kB${note})`);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
