// Builds Enceladus' surface map from NASA's Cassini global colour mosaic
// (PIA18435, 18 MB): downloads it and writes textures/2k/2k_enceladus.jpg and
// textures/8k/4k_enceladus.jpg. Dev tool only: the app itself never touches the
// network. Needs Windows (see lib/windows-image.mjs).
// Usage: node scripts/fetch-enceladus-map.mjs [path/to/PIA18435.jpg]
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeJpeg, resizeToBmp } from './lib/windows-image.mjs';

const SOURCE_URL = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia18/pia18435/PIA18435.jpg';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');

// The mosaic stretches colour into the ultraviolet and infrared and flattens the
// brightness. To the eye Enceladus is close to white and very bright, so most of
// the colour is taken out and the whole map is lifted.
const SATURATION = 0.3;
const SOURCE_MID = 135; // typical grey of the mosaic, 0–255
const TARGET_MID = 188;
const CONTRAST = 0.75;

/**
 * Recolours a bottom-up 24-bit BMP in place and turns it half way round: the
 * mosaic starts at longitude 0, the app's maps have it in the middle.
 */
function restyle(bmp) {
  const start = bmp.readUInt32LE(10);
  const width = bmp.readInt32LE(18);
  const height = Math.abs(bmp.readInt32LE(22));
  const stride = (width * 3 + 3) & ~3;
  const row = Buffer.alloc(width * 3);
  for (let y = 0; y < height; y++) {
    const at = start + y * stride;
    bmp.copy(row, 0, at, at + width * 3);
    for (let x = 0; x < width; x++) {
      const from = ((x + width / 2) % width) * 3;
      const b = row[from], g = row[from + 1], r = row[from + 2];
      const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const lifted = TARGET_MID + CONTRAST * (grey - SOURCE_MID);
      [b, g, r].forEach((v, c) => {
        bmp[at + x * 3 + c] = Math.max(0, Math.min(255, Math.round(lifted + SATURATION * (v - grey))));
      });
    }
    healSeam(bmp, at, width / 2);
  }
}

const SEAM_HALF_WIDTH = 3;

/** The mosaic's two edges differ slightly: bridges the line where they now meet. */
function healSeam(bmp, rowStart, column) {
  const left = column - SEAM_HALF_WIDTH - 1;
  const right = column + SEAM_HALF_WIDTH;
  for (let x = left + 1; x < right; x++) {
    const w = (x - left) / (right - left);
    for (let c = 0; c < 3; c++) {
      const a = bmp[rowStart + left * 3 + c];
      const b = bmp[rowStart + right * 3 + c];
      bmp[rowStart + x * 3 + c] = Math.round(a + w * (b - a));
    }
  }
}

const work = await mkdtemp(join(tmpdir(), 'enceladus-'));
try {
  let source = process.argv[2];
  if (!source) {
    console.log(`downloading ${SOURCE_URL}`);
    const res = await fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    source = join(work, 'PIA18435.jpg');
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
  }
  for (const [dir, name, width] of [['2k', '2k_enceladus', 2048], ['8k', '4k_enceladus', 4096]]) {
    const bmpPath = join(work, `${name}.bmp`);
    const target = join(ROOT, dir, `${name}.jpg`);
    resizeToBmp(resolve(source), bmpPath, width, width / 2);
    const bmp = await readFile(bmpPath);
    restyle(bmp);
    await writeFile(bmpPath, bmp);
    await mkdir(dirname(target), { recursive: true });
    encodeJpeg(bmpPath, target);
    console.log(`ok    ${dir}/${name}.jpg (${((await stat(target)).size / 1e6).toFixed(1)} MB)`);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
