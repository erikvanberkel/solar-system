// Builds the detailed ground round a rover's drive, for the Curiosity and
// Perseverance scenarios: data/ground/<crater>.json (the header) and .bin (the
// heights), and textures/ground/<crater>-patch-8k.jpg, -patch-4k.jpg and
// -ring.jpg. Dev tool only: the app itself never touches the network.
// Usage: node scripts/build-crater-ground.mjs gale|jezero
// One-off, with its own dependencies (geotiff to read the GeoTIFFs in parts,
// sharp to read the app's map and write the JPEGs); in a scratch folder run
//   npm i geotiff sharp
// and set GROUND_SCRATCH to that folder. The reads are cached there (as the
// grids they are reduced to, about 0.7 GB a crater), so a second run downloads
// nothing.
//
// Sources (USGS Astrogeology, public domain; HiRISE: NASA/JPL/University of
// Arizona; CTX: NASA/JPL/MSSS), all on asc-pds-services.s3.us-west-2.amazonaws.com
// (planetarymaps.usgs.gov redirects there). Probed with small range reads:
//   Gale DEM 1 m v3           32980 × 57440 float32, LZW, strips of one row; 3.9 GB
//   Gale ortho 25 cm v3       180000 × 280000 uint8, uncompressed strips of one row (BigTIFF); 50 GB
//   Gale HiRISE colour COG    36000 × 76000 RGB, JPEG tiles of 512², 8 overviews; 1 GB.
//                             It covers only 137.33–137.48°E, 4.56–4.88°S, inside the
//                             patch, so no ring: not used
//   Jezero HiRISE DTM 1 m     21400 × 21488 float32, uncompressed strips of one row; 1.8 GB
//   Jezero HiRISE ortho 25 cm 85600 × 85952 uint8, uncompressed strips of one row (BigTIFF); 7.4 GB
//   Jezero CTX DTM 20 m       1596 × 1512 float32, uncompressed strips of one row; 10 MB
//   Jezero CTX ortho 6 m      5322 × 5040 uint8, uncompressed strips of one row; 36 MB.
//                             Both CTX files cover 77.16–77.70°E, 18.21–18.72°N (32 × 30 km):
//                             the west of the crater, not all of it
//   HRSC–MOLA blend DEM 200 m 106694 × 53347 int16, uncompressed strips of one row (BigTIFF); 11.4 GB
// None but the COG has overviews (the CTX ortho's are tiled copies). All are
// equirectangular on the 3396.19 km sphere with centre longitude 0 and true scale
// at the equator, so x = R·lon and y = R·lat, in metres (the global DEM is in
// degrees, −180…180). Pixels stand for their centres (the Gale DEM's tie point
// is already one: PixelIsPoint).
// Reads: an uncompressed strip is read over the columns needed only, an LZW one
// (the Gale DEM) whole; 32 at a time. (geotiff warns of a few Gale DEM strips
// that lack LZW's end code; they decode whole.)
//   patch heights   every 2nd row of the 1 m DEM over the patch       Gale 0.7 GB, Jezero 0.8 GB
//   patch picture   every 3rd row of the 25 cm ortho over the patch   about 2.2 GB each
//   ring picture    Gale: every 50th row of the 25 cm ortho, whole    1 GB
//                   Jezero: all of the CTX ortho                      30 MB
//   ring heights    the global DEM over the ring                      Gale 4 MB, Jezero 1 MB
//   gap fill        Jezero: the CTX DTM and ortho round the patch     5 and 12 MB
//
// Datums: heights are metres above the areoid (the DTMs' "DeltaGeoid"). Checked
// at the landing sites against the rovers' own elevations: Curiosity −4500.97 m,
// Gale DEM −4501.0, global DEM −4502; Perseverance −2569.91 m, HiRISE DTM
// −2569.9, CTX DTM −2567.2, global DEM −2573. The global blended DEM is relative
// to the areoid too (to a sphere it would be hundreds of metres off), so no
// conversion is made. Each run prints the median gap between the fine DEM and
// its fill over the patch, which the fill is shifted by.
//
// The rules baked in (see the spec's "The patch"):
// - Patch: a lat/lon box of about 20 × 20 km round the drive, inside the HiRISE
//   DTM's box but for Jezero's westmost 1.3 km, where the drive climbs the rim.
//   Heights at 1025² nodes, each the mean of the 1 m DEM over its cell; gaps
//   filled from the coarser DEM (Jezero: CTX; Gale: the global DEM), feathered
//   over 200 m. Gale's DEM covers all of its patch; Jezero's HiRISE DTM is a
//   mosaic of strips that covers 68% of its patch, so 32% is CTX. The patch's
//   outer 500 m eases into the ring's heights.
// - Ring: round the crater, 641² nodes over the box that holds its circle, from
//   the global DEM. From easeKm[0] the heights ease (smoothstep) to 0, the globe's
//   level; the nodes are at 0 one cell's diagonal before easeKm[1], so that the
//   surface between them is 0 from easeKm[1] to radiusKm. Under the patch the ring
//   lies 30 m lower, rising over the patch's outer 500 m to meet it at its edge.
//   The starting radii (Gale 90 km, Jezero 35 km) were widened, as the rims'
//   crests (from the global DEM, every 10°) reach 86 km from Gale's centre (west,
//   south-west, north-east) and some 30 km from Jezero's (east, north-east), and
//   Jezero's patch reaches 26.6 km from it.
// - Pictures: the HiRISE greyscale over its own mean (blurred to 20 km), times
//   the colour of the app's 8k_mars.jpg blurred to 20 km, so the patch matches the
//   globe. The ring's picture is the same near the patch, from the sharpest mosaic
//   that covers (Gale: the same 25 cm ortho; Jezero: the CTX ortho); from there to
//   10 km out it turns into the global map itself times the mosaic's detail finer
//   than the map's 2.6 km pixels (the mosaic over its mean blurred to 4 km), so
//   the mosaic's edges, feathered over 2 km, don't show as an inset. Beyond the
//   mosaics it is the global map. The mosaics keep 0 for no data, and Gale's
//   darkest dunes are clipped to 0 too: holes under 1 km² are taken as black
//   pixels, larger ones as gaps. The patch's gaps are filled (feathered over
//   200 m) from the ring's mosaic at its own resolution (Jezero's CTX at 6 m, made
//   the same way), else from the ring's picture; its outer 1 km fades into the
//   ring's picture.
// - The global map's alignment, checked by correlating its brightness with the
//   global DEM's hillshade and slopes round each crater (150–250 km out): the map
//   lies 0.25–1 pixel (0.7–2.6 km) north of the DEM and within half a pixel east
//   or west. That is inside one pixel, so the map is used as it is (no mapShiftDeg).
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGroundHeights, distanceKm, gridSampler, SPHERE_KM } from '../src/astro/craterGround.js';

const S3 = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic';
const GLOBAL_DEM = `${S3}/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif`;
const GALE_ORTHO = `${S3}/MSL_Gale_Orthophoto_Mosaic_25cm_v3.tif`;
const JEZ = `${S3}/mars2020_trn`;
const CRATERS = {
  gale: {
    rover: 'curiosity',
    patch: { latDeg: [-4.877, -4.54], lonDeg: [137.232, 137.57] },
    ring: { centreDeg: [-5.4, 137.8], radiusKm: 102, easeKm: [90, 99] },
    dem: `${S3}/Mars/MSL/MSL_Gale_DEM_Mosaic_1m_v3.tif`,
    ortho: GALE_ORTHO,
    ringOrtho: { url: GALE_ORTHO, stride: 50 },
  },
  jezero: {
    rover: 'perseverance',
    patch: { latDeg: [18.31, 18.647], lonDeg: [77.2, 77.556] },
    ring: { centreDeg: [18.38, 77.58], radiusKm: 45, easeKm: [34, 42] },
    dem: `${JEZ}/HiRISE/JEZ_hirise_soc_006_DTM_MOLAtopography_DeltaGeoid_1m_Eqc_latTs0_lon0_blend40.tif`,
    demFill: `${JEZ}/CTX/JEZ_ctx_B_soc_008_DTM_MOLAtopography_DeltaGeoid_20m_Eqc_latTs0_lon0.tif`,
    ortho: `${JEZ}/HiRISE/JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first.tif`,
    ringOrtho: { url: `${JEZ}/CTX/JEZ_ctx_B_soc_008_orthoMosaic_6m_Eqc_latTs0_lon0.tif`, stride: 1 },
  },
};
const PATCH_NODES = 1025, RING_NODES = 641, PATCH_PX = 8192, RING_PX = 4096;
const DEM_STRIDE = 2, ORTHO_STRIDE = 3, CONCURRENCY = 32, QUALITY = 85;
const EDGE_EASE_M = 500; // the patch's outer band, easing into the ring's heights
const RING_DROP_M = 30; // how far the ring lies under the patch
const PICTURE_FADE_M = 1000; // the patch picture's outer band, fading into the ring's
const BLUR_FWHM_KM = 20; // the colour, and the mosaics' mean brightness
const MAP_FWHM_KM = 4; // about the global map's own resolution (2.6 km pixels)
const NEAR_PATCH_M = 10000; // how far out from the patch the ring is coloured as the patch is
const GAP_FEATHER_M = 200, MOSAIC_FEATHER_M = 2000;
const HOLE_KM2 = 1; // holes in a mosaic smaller than this are its darkest pixels, not gaps
const M_PER_DEG = (SPHERE_KM * 1000 * Math.PI) / 180;
const RAD = Math.PI / 180;

const NAME = process.argv[2];
const SCRATCH = process.env.GROUND_SCRATCH;
if (!CRATERS[NAME] || !SCRATCH) {
  console.error('Usage: GROUND_SCRATCH=<folder with geotiff and sharp> node scripts/build-crater-ground.mjs gale|jezero');
  process.exit(1);
}
const require = createRequire(join(SCRATCH, 'package.json'));
const { fromUrl, getDecoder } = require('geotiff');
const sharp = require('sharp');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(SCRATCH, 'cache');
const C = CRATERS[NAME];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const median = (xs) => {
  const s = Float64Array.from(xs).sort();
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const round = (x, digits) => Number(x.toFixed(digits));

// ---- Reading the GeoTIFFs in parts ----

async function fetchRange(url, start, length) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` } });
      if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (buf.byteLength !== length) throw new Error(`${buf.byteLength} of ${length} bytes`);
      return buf;
    } catch (err) {
      if (attempt === 6) throw new Error(`${url} @${start}: ${err.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}

const TYPED = { '1:8': Uint8Array, '2:16': Int16Array, '3:32': Float32Array };

/** A GeoTIFF's layout and place: one band in strips of one row, on Mars's sphere (retried, as geotiff reads its strip tables). */
async function openSource(url, attempt = 1) {
  try {
    return await describeSource(url);
  } catch (err) {
    if (attempt === 4 || !/fetch failed|socket/i.test(err.message)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    return openSource(url, attempt + 1);
  }
}

async function describeSource(url) {
  const tiff = await fromUrl(url);
  const image = await tiff.getImage(0);
  const fd = image.fileDirectory;
  const keys = image.getGeoKeys();
  const bits = (await fd.loadValue('BitsPerSample'))[0];
  const format = fd.hasTag('SampleFormat') ? (await fd.loadValue('SampleFormat'))[0] : 1;
  const geographic = keys.GTModelTypeGeoKey === 2;
  const ok = tiff.littleEndian && image.getSamplesPerPixel() === 1 && (await fd.loadValue('RowsPerStrip')) === 1 &&
    keys.GeogSemiMajorAxisGeoKey === keys.GeogSemiMinorAxisGeoKey &&
    (geographic || (keys.ProjCoordTransGeoKey === 17 && !keys.ProjCenterLongGeoKey && !keys.ProjStdParallel1GeoKey));
  if (!ok || !TYPED[`${format}:${bits}`]) throw new Error(`${url}: not one little-endian band in rows, equirectangular`);
  const toDeg = geographic ? 1 : 180 / (Math.PI * keys.GeogSemiMajorAxisGeoKey);
  const [ox, oy] = image.getOrigin();
  const [rx, ry] = image.getResolution();
  const half = keys.GTRasterTypeGeoKey === 2 ? 0 : 0.5; // PixelIsPoint: the tie point is a pixel's centre
  const src = {
    url, name: url.split('/').pop(), width: image.getWidth(), height: image.getHeight(), bits, Typed: TYPED[`${format}:${bits}`],
    compression: await fd.loadValue('Compression'),
    predictor: fd.hasTag('Predictor') ? await fd.loadValue('Predictor') : 1,
    nodata: image.getGDALNoData(),
    offsets: await fd.loadValue('StripOffsets'), counts: await fd.loadValue('StripByteCounts'),
    x0: (ox + half * rx) * toDeg, y0: (oy + half * ry) * toDeg, dx: rx * toDeg, dy: ry * toDeg, // pixel (0, 0)'s centre, degrees
  };
  src.lonAt = (c) => src.x0 + c * src.dx;
  src.latAt = (r) => src.y0 + r * src.dy;
  src.colOf = (lon) => (lon - src.x0) / src.dx;
  src.rowOf = (lat) => (lat - src.y0) / src.dy;
  src.valid = (v) => v === v && v !== src.nodata && v > -1e30; // ISIS's special pixels are all near −3.4e38
  console.log(`${src.name}: ${src.width} × ${src.height}, ${src.Typed.name.replace('Array', '')}, ${src.compression === 1 ? 'uncompressed' : `compression ${src.compression}`}`);
  return src;
}

/** Reads rows of a source over columns [c0, c1), handing each to onRow(row, values). */
async function readRows(src, rows, c0, c1, onRow) {
  const bytes = src.bits / 8;
  const decoder = src.compression === 1 ? null : await getDecoder(src.compression, {
    tileWidth: src.width, tileHeight: 1, planarConfiguration: 1, bitsPerSample: [src.bits], predictor: src.predictor,
  });
  let next = 0, done = 0, mb = 0;
  const worker = async () => {
    while (next < rows.length) {
      const r = rows[next++];
      const at = Number(src.offsets[r]);
      const raw = decoder ? await fetchRange(src.url, at, Number(src.counts[r])) : await fetchRange(src.url, at + c0 * bytes, (c1 - c0) * bytes);
      mb += raw.byteLength / 1e6;
      onRow(r, decoder ? new src.Typed(await decoder.decode(raw), 0, src.width).subarray(c0, c1) : new src.Typed(raw));
      if (++done % 500 === 0 || done === rows.length) process.stdout.write(`\r  ${src.name}: ${done} of ${rows.length} rows, ${mb.toFixed(0)} MB`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write('\n');
}

/** Float32 arrays kept in the cache under a hash of what made them. */
async function cached(label, params, count, length, make) {
  const file = join(CACHE, `${NAME}-${label}-${createHash('sha1').update(JSON.stringify(params)).digest('hex').slice(0, 12)}.f32`);
  if (existsSync(file)) {
    const buf = (await readFile(file)).buffer;
    return Array.from({ length: count }, (_, k) => new Float32Array(buf, k * length * 4, length));
  }
  const arrays = await make();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, Buffer.concat(arrays.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  return arrays;
}

// A grid over a lat/lon box. A grid of nodes has its first and last nodes on the
// box's edges; a picture's pixels fill the box edge to edge.
function makeGrid({ latDeg: [s, n], lonDeg: [w, e] }, cols, rows, nodes) {
  const k = nodes ? 0 : 0.5;
  const sx = (e - w) / (nodes ? cols - 1 : cols), sy = (n - s) / (nodes ? rows - 1 : rows);
  return {
    latDeg: [s, n], lonDeg: [w, e], cols, rows, nodes,
    lonAt: (c) => w + (c + k) * sx, latAt: (r) => n - (r + k) * sy,
    colOf: (lon) => (lon - w) / sx - k, rowOf: (lat) => (n - lat) / sy - k,
    /** Metres inside the box from its nearest edge (negative outside). */
    insideM: (lat, lon) => Math.min(Math.min(n - lat, lat - s) * M_PER_DEG, Math.min(lon - w, e - lon) * M_PER_DEG * Math.cos(lat * RAD)),
  };
}

/** The mean of a source's pixels over each cell of a grid (every stride-th row), and the share of them with data. */
async function cellMeans(src, grid, stride, label) {
  const n = grid.cols * grid.rows;
  const [mean, cover] = await cached(label, [src.url, grid.latDeg, grid.lonDeg, grid.cols, grid.rows, grid.nodes, stride], 2, n, async () => {
    const c0 = Math.max(0, Math.ceil(src.colOf(grid.lonAt(-0.5)))), c1 = Math.min(src.width, Math.floor(src.colOf(grid.lonAt(grid.cols - 0.5))) + 1);
    const r0 = Math.max(0, Math.ceil(src.rowOf(grid.latAt(-0.5)))), r1 = Math.min(src.height, Math.floor(src.rowOf(grid.latAt(grid.rows - 0.5))) + 1);
    const cellOfCol = Int32Array.from({ length: Math.max(0, c1 - c0) }, (_, i) => {
      const k = Math.round(grid.colOf(src.lonAt(c0 + i)));
      return k >= 0 && k < grid.cols ? k : -1;
    });
    const sum = src.Typed === Float32Array ? new Float64Array(n) : new Float32Array(n);
    const count = new Uint16Array(n), seen = new Uint16Array(n);
    const rows = [];
    for (let r = r0; r < r1; r += stride) rows.push(r);
    if (rows.length && c1 > c0) await readRows(src, rows, c0, c1, (r, values) => {
      const k = Math.round(grid.rowOf(src.latAt(r)));
      if (k < 0 || k >= grid.rows) return;
      const base = k * grid.cols;
      for (let i = 0; i < values.length; i++) {
        const cell = cellOfCol[i];
        if (cell < 0) continue;
        seen[base + cell]++;
        const v = values[i];
        if (src.valid(v)) { sum[base + cell] += v; count[base + cell]++; }
      }
    });
    const mean = new Float32Array(n), cover = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      mean[i] = count[i] ? sum[i] / count[i] : NaN;
      cover[i] = seen[i] ? count[i] / seen[i] : 0;
    }
    return [mean, cover];
  });
  return { mean, cover };
}

/** Bilinear lookup in a field, over the corners that have data (NaN if none). */
function bilinear(values, W, H, x, y) {
  x = clamp(x, 0, W - 1);
  y = clamp(y, 0, H - 1);
  const c = Math.min(W - 2, Math.floor(x)), r = Math.min(H - 2, Math.floor(y));
  const fx = x - c, fy = y - r, i = r * W + c;
  const a = values[i], b = values[i + 1], d = values[i + W], e = values[i + W + 1];
  const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wd = (1 - fx) * fy, we = fx * fy;
  if (a === a && b === b && d === d && e === e) return a * wa + b * wb + d * wd + e * we;
  let sum = 0, weight = 0;
  if (a === a) { sum += a * wa; weight += wa; }
  if (b === b) { sum += b * wb; weight += wb; }
  if (d === d) { sum += d * wd; weight += wd; }
  if (e === e) { sum += e * we; weight += we; }
  return weight > 0 ? sum / weight : NaN;
}

/** A source's pixels round a box, as they are, with a bilinear lookup. */
async function readWindow(src, { latDeg: [s, n], lonDeg: [w, e] }, label) {
  const r0 = Math.max(0, Math.floor(src.rowOf(n)) - 1), r1 = Math.min(src.height, Math.ceil(src.rowOf(s)) + 2);
  const c0 = Math.max(0, Math.floor(src.colOf(w)) - 1), c1 = Math.min(src.width, Math.ceil(src.colOf(e)) + 2);
  const W = c1 - c0, H = r1 - r0;
  const [values] = await cached(label, [src.url, r0, r1, c0, c1], 1, W * H, async () => {
    const values = new Float32Array(W * H).fill(NaN);
    await readRows(src, Array.from({ length: H }, (_, k) => r0 + k), c0, c1, (r, row) => {
      for (let i = 0; i < W; i++) if (src.valid(row[i])) values[(r - r0) * W + i] = row[i];
    });
    return [values];
  });
  return (lat, lon) => bilinear(values, W, H, src.colOf(lon) - c0, src.rowOf(lat) - r0);
}

// ---- Fields: blurs and feathers ----

/**
 * Gaussian blur (sigmas in cells across and down) of values weighted by weights,
 * normalised so that gaps and edges don't darken it; in place of values.
 */
function blur(values, weights, W, H, sigmaX, sigmaY = sigmaX) {
  const vw = Float64Array.from(values, (v, i) => (weights[i] > 0 ? v * weights[i] : 0));
  const ww = Float64Array.from(weights);
  const pass = (sigma, along, across, step, stride) => {
    const radius = Math.ceil(3 * sigma);
    const kernel = Float64Array.from({ length: 2 * radius + 1 }, (_, k) => Math.exp(-((k - radius) ** 2) / (2 * sigma * sigma)));
    const line = new Float64Array(along);
    for (const arr of [vw, ww]) {
      for (let j = 0; j < across; j++) {
        for (let i = 0; i < along; i++) line[i] = arr[j * stride + i * step];
        for (let i = 0; i < along; i++) {
          let sum = 0;
          for (let k = Math.max(-radius, -i); k <= Math.min(radius, along - 1 - i); k++) sum += line[i + k] * kernel[k + radius];
          arr[j * stride + i * step] = sum;
        }
      }
    }
  };
  pass(sigmaX, W, H, 1, W);
  pass(sigmaY, H, W, W, 1);
  for (let i = 0; i < values.length; i++) values[i] = ww[i] > 1e-6 ? vw[i] / ww[i] : NaN;
  return values;
}

/** Distance (in cells) from each cell to the nearest one without data; the grid's edges are no barrier. */
function distanceToGap(valid, W, H) {
  const d = Float32Array.from(valid, (v) => (v ? 1e9 : 0));
  const D = Math.SQRT2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!d[i]) continue;
      let m = d[i];
      if (x > 0) m = Math.min(m, d[i - 1] + 1);
      if (y > 0) {
        m = Math.min(m, d[i - W] + 1);
        if (x > 0) m = Math.min(m, d[i - W - 1] + D);
        if (x < W - 1) m = Math.min(m, d[i - W + 1] + D);
      }
      d[i] = m;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!d[i]) continue;
      let m = d[i];
      if (x < W - 1) m = Math.min(m, d[i + 1] + 1);
      if (y < H - 1) {
        m = Math.min(m, d[i + W] + 1);
        if (x < W - 1) m = Math.min(m, d[i + W + 1] + D);
        if (x > 0) m = Math.min(m, d[i + W - 1] + D);
      }
      d[i] = m;
    }
  }
  return d;
}

/**
 * Marks as data the holes in a mask of pixels with data that are smaller than
 * maxArea pixels. The mosaics keep 0 for no data, and their darkest pixels (dunes
 * in shadow) are clipped to 0 as well: small holes are those, large ones are gaps.
 */
function fillSmallHoles(valid, W, H, maxArea) {
  const seen = new Uint8Array(W * H), queue = new Int32Array(W * H);
  for (let start = 0; start < W * H; start++) {
    if (valid[start] || seen[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    const visit = (j) => {
      if (!valid[j] && !seen[j]) {
        seen[j] = 1;
        queue[tail++] = j;
      }
    };
    while (head < tail) {
      const i = queue[head++], x = i % W;
      if (x > 0) visit(i - 1);
      if (x < W - 1) visit(i + 1);
      if (i >= W) visit(i - W);
      if (i < W * (H - 1)) visit(i + W);
    }
    if (tail <= maxArea) for (let k = 0; k < tail; k++) valid[queue[k]] = 1;
  }
  return valid;
}

/**
 * A mosaic's detail: for each sigma (pixels), each pixel's brightness over the
 * mean brightness round it, blurred to that sigma; and a weight that feathers its
 * gaps over `feather` pixels. Holes under maxHole pixels are no gaps, and a
 * pixel's zeros count as black. Each blur is made on blocks of pixels, then
 * spread back bilinearly.
 */
function detail({ mean, cover }, W, H, sigmas, feather, maxHole) {
  const valid = fillSmallHoles(Uint8Array.from(cover, (c) => c >= 0.5), W, H, maxHole);
  const value = Float32Array.from(cover, (c, i) => (c > 0 ? mean[i] * c : 0));
  const ratios = sigmas.map((sigma) => {
    const b = Math.max(1, Math.round(sigma / 8));
    const BW = Math.ceil(W / b), BH = Math.ceil(H / b);
    const sum = new Float64Array(BW * BH), weight = new Float64Array(BW * BH);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!valid[i]) continue;
        const j = Math.floor(y / b) * BW + Math.floor(x / b);
        sum[j] += value[i];
        weight[j]++;
      }
    }
    const level = blur(Float64Array.from(sum, (s, j) => (weight[j] ? s / weight[j] : 0)), weight, BW, BH, sigma / b);
    const ratio = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const l = valid[i] ? bilinear(level, BW, BH, (x + 0.5) / b - 0.5, (y + 0.5) / b - 0.5) : NaN;
        ratio[i] = l > 0 ? value[i] / l : NaN;
        if (!(ratio[i] >= 0)) valid[i] = 0;
      }
    }
    return ratio;
  });
  const weight = distanceToGap(valid, W, H);
  for (let i = 0; i < W * H; i++) weight[i] = smoothstep(0, feather, weight[i]);
  return { ratios, weight };
}

// ---- The app's global map ----

async function loadMap() {
  const { data, info } = await sharp(join(ROOT, 'textures/8k/8k_mars.jpg')).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const xOf = (lon) => ((lon + 180) / 360) * W - 0.5;
  const yOf = (lat) => ((90 - lat) / 180) * H - 0.5;
  /** The map's colour at a place, bilinear, into out[0..2]. */
  const at = (lat, lon, out) => {
    const x = xOf(lon), y = clamp(yOf(lat), 0, H - 1.001);
    const c = Math.floor(x), r = Math.floor(y), fx = x - c, fy = y - r;
    const c1 = (c + 1) % W, c0 = (c + W) % W;
    for (let k = 0; k < 3; k++) {
      const top = data[(r * W + c0) * channels + k] * (1 - fx) + data[(r * W + c1) * channels + k] * fx;
      const bottom = data[((r + 1) * W + c0) * channels + k] * (1 - fx) + data[((r + 1) * W + c1) * channels + k] * fx;
      out[k] = top + (bottom - top) * fy;
    }
    return out;
  };
  /** The map blurred to BLUR_FWHM_KM round a box, with a bilinear lookup into out[0..2]. */
  const blurredAround = ({ latDeg: [s, n], lonDeg: [w, e] }) => {
    const pxKm = (180 / H) * (M_PER_DEG / 1000);
    const sigmaY = BLUR_FWHM_KM / 2.3548 / pxKm, sigmaX = sigmaY / Math.cos(((s + n) / 2) * RAD);
    const x0 = Math.floor(xOf(w) - 3 * sigmaX) - 1, x1 = Math.ceil(xOf(e) + 3 * sigmaX) + 2;
    const y0 = Math.floor(yOf(n) - 3 * sigmaY) - 1, y1 = Math.ceil(yOf(s) + 3 * sigmaY) + 2;
    const BW = x1 - x0, BH = y1 - y0;
    const ones = new Float64Array(BW * BH).fill(1);
    const blurred = [0, 1, 2].map((k) => {
      const v = new Float64Array(BW * BH);
      for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) v[y * BW + x] = data[((y0 + y) * W + ((x0 + x + W) % W)) * channels + k];
      return blur(v, ones, BW, BH, sigmaX, sigmaY);
    });
    return (lat, lon, out) => {
      for (let k = 0; k < 3; k++) out[k] = bilinear(blurred[k], BW, BH, xOf(lon) - x0, yOf(lat) - y0);
      return out;
    };
  };
  return { at, blurredAround };
}

// ---- The build ----

/** Where a waypoint stands: the route at its distance along. */
function placeAlong({ path, pathAlongM }, alongM) {
  let lo = 0, hi = pathAlongM.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pathAlongM[mid] <= alongM) lo = mid;
    else hi = mid;
  }
  const span = pathAlongM[hi] - pathAlongM[lo];
  const f = span > 0 ? clamp((alongM - pathAlongM[lo]) / span, 0, 1) : 0;
  return [path[2 * lo] + (path[2 * hi] - path[2 * lo]) * f, path[2 * lo + 1] + (path[2 * hi + 1] - path[2 * lo + 1]) * f];
}

/** The box that holds a circle on the sphere. */
function ringBox({ centreDeg: [lat, lon], radiusKm }) {
  const d = radiusKm / SPHERE_KM;
  const dLat = d / RAD, dLon = Math.asin(Math.sin(d) / Math.cos(lat * RAD)) / RAD;
  return { latDeg: [round(lat - dLat - 1e-4, 4), round(lat + dLat + 1e-4, 4)], lonDeg: [round(lon - dLon - 1e-4, 4), round(lon + dLon + 1e-4, 4)] };
}

async function buildHeights(patchGrid, ringGrid) {
  console.log('Heights');
  const globalDem = await readWindow(await openSource(GLOBAL_DEM), ringGrid, 'global-dem');
  const fillDem = C.demFill ? await readWindow(await openSource(C.demFill), { latDeg: [patchGrid.latDeg[0] - 0.01, patchGrid.latDeg[1] + 0.01], lonDeg: [patchGrid.lonDeg[0] - 0.01, patchGrid.lonDeg[1] + 0.01] }, 'fill-dem') : null;
  const fine = await cellMeans(await openSource(C.dem), patchGrid, DEM_STRIDE, 'patch-dem');

  // The ring: the global DEM, eased to 0 past the rim, and lowered under the patch.
  const { centreDeg: [clat, clon], easeKm: [e0, e1] } = C.ring;
  // A cell's diagonal where the cells are widest (nearest the equator).
  const [south, north] = ringGrid.latDeg;
  const sy = (north - south) / (RING_NODES - 1), sx = (ringGrid.lonDeg[1] - ringGrid.lonDeg[0]) / (RING_NODES - 1);
  const widest = south * north <= 0 ? 1 : Math.cos(Math.min(Math.abs(south), Math.abs(north)) * RAD);
  const diagKm = (Math.hypot(sy, sx * widest) * M_PER_DEG) / 1000 + 0.001;
  const ring = new Int16Array(RING_NODES * RING_NODES);
  for (let r = 0; r < RING_NODES; r++) {
    for (let c = 0; c < RING_NODES; c++) {
      const lat = ringGrid.latAt(r), lon = ringGrid.lonAt(c);
      const km = distanceKm(clat, clon, lat, lon);
      if (km >= e1 - diagKm) continue;
      const base = globalDem(lat, lon);
      if (!(base === base)) throw new Error(`no global height at ${lat}, ${lon}`);
      const inside = patchGrid.insideM(lat, lon);
      const h = base * (1 - smoothstep(e0, e1 - diagKm, km)) - (inside > 0 ? RING_DROP_M * smoothstep(0, EDGE_EASE_M, inside) : 0);
      ring[r * RING_NODES + c] = Math.round(h * 4);
    }
  }
  const ringAt = gridSampler(ringGrid, ring, 0);

  // The patch: the fine DEM's cell means, its gaps filled from the coarser DEM,
  // easing at its edge into the ring.
  const n = PATCH_NODES * PATCH_NODES;
  const coarse = new Float32Array(n), valid = new Uint8Array(n), gaps = [], globalGaps = [];
  for (let r = 0; r < PATCH_NODES; r++) {
    for (let c = 0; c < PATCH_NODES; c++) {
      const i = r * PATCH_NODES + c, lat = patchGrid.latAt(r), lon = patchGrid.lonAt(c);
      const g = globalDem(lat, lon), f = fillDem?.(lat, lon);
      coarse[i] = f === f && f !== undefined ? f : g;
      valid[i] = fine.cover[i] >= 0.5 && fine.mean[i] === fine.mean[i];
      if (valid[i] && i % 7 === 0) {
        gaps.push(fine.mean[i] - coarse[i]);
        globalGaps.push(fine.mean[i] - g);
      }
    }
  }
  const fillShift = median(gaps);
  const filled = n - valid.reduce((a, v) => a + v, 0);
  console.log(`  fine DEM − global DEM over the patch: median ${median(globalGaps).toFixed(1)} m`);
  console.log(`  ${((100 * filled) / n).toFixed(2)}% of the patch filled from the ${C.demFill ? 'CTX' : 'global'} DEM, shifted by ${fillShift.toFixed(1)} m`);
  const near = distanceToGap(valid, PATCH_NODES, PATCH_NODES);
  const featherNodes = GAP_FEATHER_M / ((patchGrid.latDeg[1] - patchGrid.latDeg[0]) / (PATCH_NODES - 1) * M_PER_DEG);
  const patch = new Int16Array(n);
  for (let r = 0; r < PATCH_NODES; r++) {
    for (let c = 0; c < PATCH_NODES; c++) {
      const i = r * PATCH_NODES + c, lat = patchGrid.latAt(r), lon = patchGrid.lonAt(c);
      const fill = coarse[i] + fillShift;
      const h = valid[i] ? fill + (fine.mean[i] - fill) * smoothstep(0, featherNodes, near[i]) : fill;
      const edge = ringAt(lat, lon);
      patch[i] = Math.round((edge + (h - edge) * smoothstep(0, EDGE_EASE_M, patchGrid.insideM(lat, lon))) * 4);
    }
  }
  return { patch, ring };
}

async function buildPictures(patchGrid, ringGrid) {
  console.log('Pictures');
  const map = await loadMap();
  const colourAt = map.blurredAround(ringGrid);
  const g = [0, 0, 0], c = [0, 0, 0];

  // The ring: near the patch, the mosaic's detail on the blurred colour, as the
  // patch has it; further out, the global map with only the mosaic's finer detail
  // (below the map's resolution), so the mosaic's edges don't show; feathered
  // into the map.
  const ringPx = makeGrid(ringGrid, RING_PX, RING_PX, false);
  const ringKmPerPx = ((ringGrid.latDeg[1] - ringGrid.latDeg[0]) * M_PER_DEG) / 1000 / RING_PX;
  const ringLayer = await cellMeans(await openSource(C.ringOrtho.url), ringPx, C.ringOrtho.stride, 'ring-grey');
  const ringDetail = detail(ringLayer, RING_PX, RING_PX, [BLUR_FWHM_KM, MAP_FWHM_KM].map((km) => km / 2.3548 / ringKmPerPx), MOSAIC_FEATHER_M / 1000 / ringKmPerPx, HOLE_KM2 / ringKmPerPx ** 2);
  const [coloured, finer] = ringDetail.ratios;
  const ring = Buffer.alloc(RING_PX * RING_PX * 3);
  for (let y = 0; y < RING_PX; y++) {
    const lat = ringPx.latAt(y);
    for (let x = 0; x < RING_PX; x++) {
      const i = y * RING_PX + x, lon = ringPx.lonAt(x);
      map.at(lat, lon, g);
      const w = ringDetail.weight[i];
      const near = w > 0 ? 1 - smoothstep(0, NEAR_PATCH_M, -patchGrid.insideM(lat, lon)) : 0;
      if (near > 0) colourAt(lat, lon, c);
      for (let k = 0; k < 3; k++) {
        const v = w > 0 ? w * (near * c[k] * coloured[i] + (1 - near) * g[k] * finer[i]) + (1 - w) * g[k] : g[k];
        ring[i * 3 + k] = clamp(Math.round(v), 0, 255);
      }
    }
  }

  // The patch: the HiRISE detail on the blurred colour; its gaps filled from the
  // ring's mosaic at that mosaic's own resolution (Jezero's CTX, 6 m), else from
  // the ring's picture; its outer edge fading into the ring's picture.
  const patchPx = makeGrid(patchGrid, PATCH_PX, PATCH_PX, false);
  const patchMPerPx = ((patchGrid.latDeg[1] - patchGrid.latDeg[0]) * M_PER_DEG) / PATCH_PX;
  const sigma = (BLUR_FWHM_KM * 1000) / 2.3548 / patchMPerPx, feather = GAP_FEATHER_M / patchMPerPx, hole = (HOLE_KM2 * 1e6) / patchMPerPx ** 2;
  const patchDetail = detail(await cellMeans(await openSource(C.ortho), patchPx, ORTHO_STRIDE, 'patch-grey'), PATCH_PX, PATCH_PX, [sigma], feather, hole);
  let fillDetail = null;
  if (C.ringOrtho.url !== C.ortho) {
    const fillAt = await readWindow(await openSource(C.ringOrtho.url), patchGrid, 'patch-fill-grey');
    const mean = new Float32Array(PATCH_PX * PATCH_PX), cover = new Float32Array(PATCH_PX * PATCH_PX);
    for (let y = 0; y < PATCH_PX; y++) {
      for (let x = 0; x < PATCH_PX; x++) {
        const i = y * PATCH_PX + x;
        mean[i] = fillAt(patchPx.latAt(y), patchPx.lonAt(x));
        cover[i] = mean[i] === mean[i] ? 1 : 0;
      }
    }
    fillDetail = detail({ mean, cover }, PATCH_PX, PATCH_PX, [sigma], feather, hole);
  }
  const patch = Buffer.alloc(PATCH_PX * PATCH_PX * 3);
  for (let y = 0; y < PATCH_PX; y++) {
    const lat = patchPx.latAt(y);
    const ry = clamp(ringPx.rowOf(lat), 0, RING_PX - 1.001);
    for (let x = 0; x < PATCH_PX; x++) {
      const i = y * PATCH_PX + x, lon = patchPx.lonAt(x);
      const edge = smoothstep(0, PICTURE_FADE_M, patchGrid.insideM(lat, lon));
      const w = patchDetail.weight[i], wf = fillDetail ? fillDetail.weight[i] : 0;
      if (edge > 0 && (w > 0 || wf > 0)) colourAt(lat, lon, c);
      const rx = clamp(ringPx.colOf(lon), 0, RING_PX - 1.001);
      const r0 = Math.floor(ry), c0 = Math.floor(rx), fy = ry - r0, fx = rx - c0;
      for (let k = 0; k < 3; k++) {
        const j = (r0 * RING_PX + c0) * 3 + k;
        const under = (ring[j] * (1 - fx) + ring[j + 3] * fx) * (1 - fy) + (ring[j + RING_PX * 3] * (1 - fx) + ring[j + RING_PX * 3 + 3] * fx) * fy;
        let v = under;
        if (edge > 0) {
          if (wf > 0) v = wf * c[k] * fillDetail.ratios[0][i] + (1 - wf) * v;
          if (w > 0) v = w * c[k] * patchDetail.ratios[0][i] + (1 - w) * v;
          v = edge * v + (1 - edge) * under;
        }
        patch[i * 3 + k] = clamp(Math.round(v), 0, 255);
      }
    }
  }
  return { patch, ring };
}

async function main() {
  const { rover, patch: patchBox, ring: ringSpec } = C;
  const box = ringBox(ringSpec);
  const patchGrid = makeGrid(patchBox, PATCH_NODES, PATCH_NODES, true);
  const ringGrid = makeGrid(box, RING_NODES, RING_NODES, true);
  for (const [lat, lon] of [[patchBox.latDeg[0], patchBox.lonDeg[0]], [patchBox.latDeg[0], patchBox.lonDeg[1]], [patchBox.latDeg[1], patchBox.lonDeg[0]], [patchBox.latDeg[1], patchBox.lonDeg[1]]]) {
    if (distanceKm(...ringSpec.centreDeg, lat, lon) > ringSpec.easeKm[0] - 1) throw new Error('the patch reaches into the ring\'s ease');
  }

  const heights = await buildHeights(patchGrid, ringGrid);
  const header = {
    crater: NAME,
    patch: { ...patchBox, cols: PATCH_NODES, rows: PATCH_NODES, picture: { hi: `ground/${NAME}-patch-8k.jpg`, lo: `ground/${NAME}-patch-4k.jpg` } },
    ring: { ...ringSpec, ...box, cols: RING_NODES, rows: RING_NODES, picture: `ground/${NAME}-ring.jpg` },
    heights: `ground/${NAME}.bin`,
    waypointOffsetM: 0,
    sources: [
      C.dem, ...(C.demFill ? [C.demFill] : []), C.ortho, ...(C.ringOrtho.url !== C.ortho ? [C.ringOrtho.url] : []), GLOBAL_DEM,
      'textures/8k/8k_mars.jpg (Solar System Scope, CC BY 4.0): colour',
    ],
  };
  const all = new Int16Array(heights.patch.length + heights.ring.length);
  all.set(heights.patch);
  all.set(heights.ring, heights.patch.length);

  // How the ground lies under the rover's own elevations.
  const ground = createGroundHeights(header, all);
  const { drive } = JSON.parse(await readFile(join(ROOT, `data/${rover}.json`), 'utf8'));
  const diffs = drive.waypoints.map((w) => w[5] - ground.heightM(...placeAlong(drive, w[3])));
  header.waypointOffsetM = round(median(diffs), 2);
  const misses = diffs.map((d) => Math.abs(d - header.waypointOffsetM));
  console.log(`  waypoints: median offset ${header.waypointOffsetM} m; misses after it: every 25th up to ${Math.max(...misses.filter((_, i) => i % 25 === 0)).toFixed(1)} m, all up to ${Math.max(...misses).toFixed(1)} m (median ${median(misses).toFixed(1)} m)`);

  await mkdir(join(ROOT, 'data/ground'), { recursive: true });
  await writeFile(join(ROOT, `data/${header.heights}`), Buffer.from(all.buffer));
  const json = JSON.stringify(header, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_, list) => `[${list.split(/,\s+/).join(', ')}]`);
  await writeFile(join(ROOT, `data/ground/${NAME}.json`), json + '\n');

  const pictures = await buildPictures(patchGrid, ringGrid);
  await mkdir(join(ROOT, 'textures/ground'), { recursive: true });
  const jpeg = (buf, size, file, resize) => {
    let img = sharp(buf, { raw: { width: size, height: size, channels: 3 }, limitInputPixels: false });
    if (resize) img = img.resize(resize, resize, { kernel: 'lanczos3' });
    return img.jpeg({ quality: QUALITY, mozjpeg: true }).toFile(join(ROOT, 'textures', file));
  };
  await jpeg(pictures.patch, PATCH_PX, header.patch.picture.hi);
  await jpeg(pictures.patch, PATCH_PX, header.patch.picture.lo, PATCH_PX / 2);
  await jpeg(pictures.ring, RING_PX, header.ring.picture);
  for (const file of [`data/${header.heights}`, ...[header.patch.picture.hi, header.patch.picture.lo, header.ring.picture].map((f) => `textures/${f}`)]) {
    console.log(`${file}: ${((await stat(join(ROOT, file))).size / 1e6).toFixed(2)} MB`);
  }
}

await main();
