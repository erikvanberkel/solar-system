// The laser network between Starlink satellites, as a model. SpaceX says each
// satellite carries three lasers but does not publish which satellites they
// point at, so here each one links to its neighbours ahead and behind in its
// own orbit plane and to the nearest satellite of a neighbouring plane.

export const LASER = {
  maxKm: 5000, // a link over 5,400 km has been reported
  clearanceKm: 100, // the beam stays this far above the ground, clear of the air
  minAltitudeKm: 340, // lower satellites are being raised or brought down
  crossMaxNormalDeg: 20, // a neighbouring plane: tilted at most this much, flying the same way
  crossSearchKm: 1000, // cross-plane neighbours are typically 300–500 km apart
  crossCandidates: 4,
  slots: 3,
};

const EARTH_RADIUS_KM = 6378.1;
const CELL_KM = 1000;
const GRID = 24; // cells per axis, centred on Earth: ±12,000 km
const MIN_CENTRE_KM = EARTH_RADIUS_KM + LASER.clearanceKm;

/** Whether two satellites can hold a laser link: close enough, with the beam clear of the atmosphere. */
export function linkOk(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > LASER.maxKm * LASER.maxKm) return false;
  // Closest point of the segment to Earth's centre.
  const t = d2 > 0 ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy + a[2] * dz) / d2)) : 0;
  const x = a[0] + t * dx, y = a[1] + t * dy, z = a[2] + t * dz;
  return x * x + y * y + z * z >= MIN_CENTRE_KM * MIN_CENTRE_KM;
}

const at = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];

/**
 * Links for every satellite at jd. `links[3i]` is the satellite ahead of i in
 * its plane, `links[3i + 1]` the one behind, `links[3i + 2]` its partner in a
 * neighbouring plane; −1 where there is none. Every link is mutual.
 */
export function buildLaserMesh(constellation, positionsKm, jd) {
  const { count, shell, planeId, radiusKm } = constellation;
  const links = new Int32Array(3 * count).fill(-1);
  const active = new Uint8Array(count);
  for (let i = 0; i < count; i++) active[i] = radiusKm[i] - EARTH_RADIUS_KM >= LASER.minAltitudeKm ? 1 : 0;

  // Along each plane: neighbours in order of how far round the orbit they are.
  const u = constellation.argLatAt(jd);
  const planes = new Map();
  for (let i = 0; i < count; i++) {
    if (!active[i]) continue;
    const list = planes.get(planeId[i]);
    if (list) list.push(i);
    else planes.set(planeId[i], [i]);
  }
  for (const members of planes.values()) {
    const n = members.length;
    if (n < 2) continue;
    members.sort((x, y) => u[x] - u[y]);
    for (let k = 0; k < (n === 2 ? 1 : n); k++) {
      const i = members[k], j = members[(k + 1) % n];
      if (!linkOk(at(positionsKm, i), at(positionsKm, j))) continue;
      links[3 * i] = j;
      links[3 * j + 1] = i;
    }
  }

  // Across planes: a coarse grid finds nearby satellites; the closest pairs are matched first.
  const head = new Int32Array(GRID * GRID * GRID).fill(-1);
  const next = new Int32Array(count).fill(-1);
  const cellOf = (v) => Math.min(GRID - 1, Math.max(0, Math.floor(v / CELL_KM) + GRID / 2));
  const cells = new Int32Array(3 * count);
  for (let i = 0; i < count; i++) {
    if (!active[i]) continue;
    const cx = cellOf(positionsKm[3 * i]), cy = cellOf(positionsKm[3 * i + 1]), cz = cellOf(positionsKm[3 * i + 2]);
    cells[3 * i] = cx;
    cells[3 * i + 1] = cy;
    cells[3 * i + 2] = cz;
    const c = (cx * GRID + cy) * GRID + cz;
    next[i] = head[c];
    head[c] = i;
  }
  const normals = constellation.normalsAt(jd);
  const cosMax = Math.cos((LASER.crossMaxNormalDeg * Math.PI) / 180);
  const reach = Math.ceil(LASER.crossSearchKm / CELL_KM);
  const search2 = LASER.crossSearchKm * LASER.crossSearchKm;
  const K = LASER.crossCandidates;
  const proposals = [];
  const bestD = new Float64Array(K), bestJ = new Int32Array(K);
  for (let i = 0; i < count; i++) {
    if (!active[i]) continue;
    bestD.fill(Infinity);
    bestJ.fill(-1);
    const xi = positionsKm[3 * i], yi = positionsKm[3 * i + 1], zi = positionsKm[3 * i + 2];
    const [cx, cy, cz] = [cells[3 * i], cells[3 * i + 1], cells[3 * i + 2]];
    for (let gx = Math.max(0, cx - reach); gx <= Math.min(GRID - 1, cx + reach); gx++) {
      for (let gy = Math.max(0, cy - reach); gy <= Math.min(GRID - 1, cy + reach); gy++) {
        for (let gz = Math.max(0, cz - reach); gz <= Math.min(GRID - 1, cz + reach); gz++) {
          for (let j = head[(gx * GRID + gy) * GRID + gz]; j >= 0; j = next[j]) {
            if (j <= i || shell[j] !== shell[i] || planeId[j] === planeId[i]) continue;
            const dx = positionsKm[3 * j] - xi, dy = positionsKm[3 * j + 1] - yi, dz = positionsKm[3 * j + 2] - zi;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > search2 || d2 >= bestD[K - 1]) continue;
            const c = normals[3 * i] * normals[3 * j] + normals[3 * i + 1] * normals[3 * j + 1] + normals[3 * i + 2] * normals[3 * j + 2];
            if (c < cosMax) continue;
            let k = K - 1;
            while (k > 0 && bestD[k - 1] > d2) {
              bestD[k] = bestD[k - 1];
              bestJ[k] = bestJ[k - 1];
              k--;
            }
            bestD[k] = d2;
            bestJ[k] = j;
          }
        }
      }
    }
    for (let k = 0; k < K && bestJ[k] >= 0; k++) proposals.push([bestD[k], i, bestJ[k]]);
  }
  proposals.sort((p, q) => p[0] - q[0]);
  for (const [, i, j] of proposals) {
    if (links[3 * i + 2] >= 0 || links[3 * j + 2] >= 0) continue;
    if (!linkOk(at(positionsKm, i), at(positionsKm, j))) continue;
    links[3 * i + 2] = j;
    links[3 * j + 2] = i;
  }
  return { links, active, jd };
}
