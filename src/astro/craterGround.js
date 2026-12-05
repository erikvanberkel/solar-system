// The detailed ground round a rover: pure helpers, no rendering. The data comes
// from data/ground/<crater>.json and .bin (built by scripts/build-crater-ground.mjs).
// Two grids of heights, in metres above the areoid (Mars's mean level), which is
// the level of the drawn globe: a fine patch round the drive, and a coarse ring
// round the crater that eases down to the globe's level at its edge. Each grid's
// nodes run from its box's north-west corner to its south-east corner, north row
// first, the first and last nodes on the box's edges.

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
