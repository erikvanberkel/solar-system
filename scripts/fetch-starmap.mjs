// Builds the Milky Way backdrop from NASA's Deep Star Maps 2020: downloads the 8K
// EXR (125 MB) and writes textures/2k/2k_starmap.jpg and textures/8k/8k_starmap.jpg.
// Dev tool only: the app itself never touches the network. Needs Windows, whose
// built-in imaging library does the JPEG encoding.
// Usage: node scripts/fetch-starmap.mjs [path/to/starmap_2020_8k.exr]
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const URL_8K = 'https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/starmap_2020_8k.exr';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
const WIDTH = 8192;
const HEIGHT = 4096;
// Brightens the map's linear values before they are stored: high enough for the
// star clouds and dust lanes to show, low enough to keep the sky between them black.
const EXPOSURE = 3;
const JPEG_QUALITY = 90;

/** Half floats (as raw 16-bit values) → numbers. */
function halfTable() {
  const table = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const e = (h >> 10) & 31;
    const m = h & 1023;
    const v = e === 0 ? m * 2 ** -24 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15);
    table[h] = h & 0x8000 ? 0 : v;
  }
  return table;
}

/**
 * Reads this one kind of OpenEXR file: scanlines, ZIP compression, half-float
 * B, G, R. Returns linear RGB, top row first.
 */
function decodeExr(file) {
  let p = 8; // magic number and version
  const text = () => {
    const end = file.indexOf(0, p);
    const s = file.toString('latin1', p, end);
    p = end + 1;
    return s;
  };
  const attributes = new Map();
  for (let name = text(); name; name = text()) {
    text(); // type
    const size = file.readUInt32LE(p);
    attributes.set(name, file.subarray(p + 4, p + 4 + size));
    p += 4 + size;
  }
  const window = attributes.get('dataWindow');
  const channels = attributes.get('channels');
  if (
    file.readUInt32LE(0) !== 20000630 || attributes.get('compression')?.[0] !== 3 ||
    window.readInt32LE(8) !== WIDTH - 1 || window.readInt32LE(12) !== HEIGHT - 1 ||
    channels.length !== 55 || [0, 18, 36].some((i) => channels.readInt32LE(i + 2) !== 1)
  ) {
    throw new Error('not the expected 8192 x 4096, ZIP-compressed, half-float EXR');
  }

  const half = halfTable();
  const rgb = new Float32Array(WIDTH * HEIGHT * 3);
  for (let block = 0; block < HEIGHT / 16; block++) {
    const at = Number(file.readBigUInt64LE(p + 8 * block));
    const y = file.readInt32LE(at);
    const size = file.readInt32LE(at + 4);
    const rawSize = WIDTH * 16 * 6;
    let data = file.subarray(at + 8, at + 8 + size);
    if (size !== rawSize) {
      // Undo ZIP, then the byte differencing, then the split into two byte halves.
      const packed = inflateSync(data);
      for (let i = 1; i < packed.length; i++) packed[i] = (packed[i - 1] + packed[i] - 128) & 255;
      data = Buffer.alloc(rawSize);
      for (let i = 0; i < rawSize; i++) data[i] = packed[(i & 1 ? rawSize / 2 : 0) + (i >> 1)];
    }
    for (let row = 0; row < 16; row++) {
      for (let c = 0; c < 3; c++) {
        for (let x = 0; x < WIDTH; x++) {
          const value = half[data.readUInt16LE(((row * 3 + c) * WIDTH + x) * 2)];
          rgb[((y + row) * WIDTH + x) * 3 + (2 - c)] = value; // stored B, G, R
        }
      }
    }
  }
  return rgb;
}

const toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/**
 * A 24-bit BMP of the map shrunk by a whole factor. Averaging is done on the
 * linear values, so a star keeps its total light.
 */
function toBmp(rgb, factor) {
  const w = WIDTH / factor;
  const h = HEIGHT / factor;
  const bmp = Buffer.alloc(54 + w * h * 3);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(w, 18);
  bmp.writeInt32LE(-h, 22); // top row first
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  const sum = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sum.fill(0);
      for (let j = 0; j < factor; j++) {
        for (let i = 0; i < factor; i++) {
          const at = ((y * factor + j) * WIDTH + x * factor + i) * 3;
          for (let c = 0; c < 3; c++) sum[c] += rgb[at + c];
        }
      }
      for (let c = 0; c < 3; c++) {
        const linear = Math.min(1, (EXPOSURE * sum[c]) / factor ** 2);
        // Half a step of noise either way hides banding in the faint glow.
        const dithered = 255 * toSrgb(linear) + (linear > 0 ? Math.random() - 0.5 : 0);
        bmp[54 + (y * w + x) * 3 + (2 - c)] = Math.max(0, Math.min(255, Math.round(dithered)));
      }
    }
  }
  return bmp;
}

function encodeJpeg(bmpPath, jpegPath) {
  const quote = (s) => `'${s.replaceAll("'", "''")}'`;
  const script = [
    'Add-Type -AssemblyName System.Drawing',
    `$image = [System.Drawing.Image]::FromFile(${quote(bmpPath)})`,
    "$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }",
    '$options = New-Object System.Drawing.Imaging.EncoderParameters 1',
    `$options.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]${JPEG_QUALITY})`,
    `$image.Save(${quote(jpegPath)}, $codec, $options)`,
    '$image.Dispose()',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'; ${script}`], { stdio: 'inherit' });
}

const work = await mkdtemp(join(tmpdir(), 'starmap-'));
try {
  let source = process.argv[2];
  if (!source) {
    console.log(`downloading ${URL_8K}`);
    const res = await fetch(URL_8K);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    source = join(work, 'starmap_2020_8k.exr');
    await writeFile(source, Buffer.from(await res.arrayBuffer()));
  }
  const rgb = decodeExr(await readFile(resolve(source)));
  for (const [dir, factor] of [['2k', 4], ['8k', 1]]) {
    const bmpPath = join(work, `${dir}.bmp`);
    const target = join(ROOT, dir, `${dir}_starmap.jpg`);
    await writeFile(bmpPath, toBmp(rgb, factor));
    await mkdir(dirname(target), { recursive: true });
    encodeJpeg(bmpPath, target);
    console.log(`ok    ${dir}/${dir}_starmap.jpg (${((await readFile(target)).length / 1e6).toFixed(1)} MB)`);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
