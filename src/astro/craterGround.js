// The detailed ground round a rover: pure helpers, no rendering. The data comes
// from data/ground/<crater>.json and .bin (built by scripts/build-crater-ground.mjs).
// Two grids of heights, in metres above the areoid (Mars's mean level), which is
// the level of the drawn globe: a fine patch round the drive, and a coarse ring
// round the crater that eases down to the globe's level at its edge. Each grid's
// nodes run from its box's north-west corner to its south-east corner, north row
// first, the first and last nodes on the box's edges.
import { MARS } from './marsFixed.js';

const RAD = Math.PI / 180;
/** Radius (km) of the sphere the maps are drawn on, and on which ground distances are measured. */
export const SPHERE_KM = 3396.19;

/** Great-circle distance (km) between two places. */
export function distanceKm(latA, lonA, latB, lonB) {
  const s = Math.sin(((latB - latA) * RAD) / 2);
  const t = Math.sin(((lonB - lonA) * RAD) / 2);
  const h = s * s + Math.cos(latA * RAD) * Math.cos(latB * RAD) * t * t;
  return 2 * SPHERE_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Bilinear lookup (metres) in one grid of the heights (quarter metres), read from `start` on. */
export function gridSampler({ latDeg: [s, n], lonDeg: [w, e], cols, rows }, heights, start) {
  return (lat, lon) => {
    const y = Math.min(rows - 1, Math.max(0, ((n - lat) / (n - s)) * (rows - 1)));
    const x = Math.min(cols - 1, Math.max(0, ((lon - w) / (e - w)) * (cols - 1)));
    const r = Math.min(rows - 2, Math.floor(y)), c = Math.min(cols - 2, Math.floor(x));
    const fy = y - r, fx = x - c;
    const i = start + r * cols + c;
    const top = heights[i] + (heights[i + 1] - heights[i]) * fx;
    const bottom = heights[i + cols] + (heights[i + cols + 1] - heights[i + cols]) * fx;
    return (top + (bottom - top) * fy) / 4;
  };
}

/**
 * The ground's heights from its header and its Int16 heights (quarter metres;
 * the patch's nodes, then the ring's). heightM is the patch where it covers, else
 * the ring within its radius, else 0 (the globe's level).
 */
export function createGroundHeights(header, heights) {
  const { patch, ring } = header;
  const patchAt = gridSampler(patch, heights, 0);
  const ringAt = gridSampler(ring, heights, patch.cols * patch.rows);
  const inPatch = (lat, lon) =>
    lat >= patch.latDeg[0] && lat <= patch.latDeg[1] && lon >= patch.lonDeg[0] && lon <= patch.lonDeg[1];
  const inRing = (lat, lon) => distanceKm(ring.centreDeg[0], ring.centreDeg[1], lat, lon) <= ring.radiusKm;
  return {
    heightM: (lat, lon) => (inPatch(lat, lon) ? patchAt(lat, lon) : inRing(lat, lon) ? ringAt(lat, lon) : 0),
    inPatch,
    inRing,
  };
}

/**
 * Where a grid's nodes lie on the drawn Mars: three numbers a node, km in Mars's
 * body frame from `centreKm` (so that they keep their precision as 32-bit
 * numbers), north row first. `heightM(lat, lon)` is the ground's height there.
 * The places are bodyPointKm's, with the angles worked out once a row and once a
 * column: a patch has a million nodes, and the page waits for them.
 */
export function gridPositions({ latDeg: [s, n], lonDeg: [w, e], cols, rows }, heightM, centreKm) {
  const out = new Float32Array(3 * cols * rows);
  const lons = Float64Array.from({ length: cols }, (_, c) => w + ((e - w) * c) / (cols - 1));
  const cosLon = lons.map((lon) => Math.cos(lon * RAD)), sinLon = lons.map((lon) => Math.sin(lon * RAD));
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const lat = n - ((n - s) * r) / (rows - 1);
    const fromAxis = MARS.equatorialKm * Math.cos(lat * RAD), alongAxis = MARS.polarKm * Math.sin(lat * RAD);
    const radius = Math.hypot(fromAxis, alongAxis);
    for (let c = 0; c < cols; c++) {
      const k = 1 + heightM(lat, lons[c]) / 1000 / radius;
      out[i++] = fromAxis * cosLon[c] * k - centreKm[0];
      out[i++] = alongAxis * k - centreKm[1];
      out[i++] = -fromAxis * sinLon[c] * k - centreKm[2];
    }
  }
  return out;
}

/** The triangles of a grid of nodes, two a cell, each wound so that it faces up from the ground. */
export function gridTriangles(cols, rows) {
  const out = new Uint32Array(6 * (cols - 1) * (rows - 1));
  let i = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const nw = r * cols + c, sw = nw + cols;
      out[i++] = nw; out[i++] = sw; out[i++] = nw + 1;
      out[i++] = sw; out[i++] = sw + 1; out[i++] = nw + 1;
    }
  }
  return out;
}

/** The nodes on a grid's edge, once round from its north-west corner by the east. */
export function gridEdge(cols, rows) {
  const out = [];
  for (let c = 0; c < cols - 1; c++) out.push(c);
  for (let r = 0; r < rows - 1; r++) out.push(r * cols + cols - 1);
  for (let c = cols - 1; c > 0; c--) out.push((rows - 1) * cols + c);
  for (let r = rows - 1; r > 0; r--) out.push(r * cols);
  return out;
}

/** `count` places [lat, lon] evenly round the circle `radiusKm` over the ground from a centre [lat, lon]. */
export function circleDeg([lat, lon], radiusKm, count) {
  const p1 = lat * RAD, d = radiusKm / SPHERE_KM;
  return Array.from({ length: count }, (_, k) => {
    const b = (2 * Math.PI * k) / count;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const dl = Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [p2 / RAD, lon + dl / RAD];
  });
}
