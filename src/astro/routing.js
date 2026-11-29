// How a message crosses Starlink: up from a dish to a satellite in view, along
// laser links while no ground station is in reach, down to the first station it
// can reach, and on through fibre on the ground. Positions are km in one frame.
import { elevationDeg, greatCircleKm, greatCirclePoints } from './earthFixed.js';
import { linkOk } from './laserMesh.js';

export const SIGNAL = {
  cKmS: 299792.458,
  minElevationDeg: 25, // dishes and stations look no lower than this
  fibreFactor: 1.4, // cables wander: the ground leg is taken as 1.4 × the great circle
  fibreSpeedFraction: 2 / 3, // light in glass
};

const FIBRE_POINTS = 48;
const FIBRE_LIFT_KM = 5;
// A satellite 600 km up is below 25° for anyone more than about 9.5° round the Earth from it.
const VIEW_COS = Math.cos((12 * Math.PI) / 180);

const at = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Smallest-first queue of [cost, node] pairs. */
function createHeap() {
  const cost = [], node = [];
  return {
    get size() {
      return cost.length;
    },
    push(c, n) {
      let i = cost.length;
      cost.push(c);
      node.push(n);
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (cost[up] <= c) break;
        cost[i] = cost[up];
        node[i] = node[up];
        i = up;
      }
      cost[i] = c;
      node[i] = n;
    },
    /** Removes the cheapest entry and returns its node; its cost is left in `last`. */
    pop() {
      const top = node[0];
      this.last = cost[0];
      const c = cost.pop(), n = node.pop();
      if (cost.length) {
        let i = 0;
        for (;;) {
          let child = 2 * i + 1;
          if (child >= cost.length) break;
          if (child + 1 < cost.length && cost[child + 1] < cost[child]) child++;
          if (cost[child] >= c) break;
          cost[i] = cost[child];
          node[i] = node[child];
          i = child;
        }
        cost[i] = c;
        node[i] = n;
      }
      return top;
    },
  };
}

/**
 * The quickest path from a dish at startKm to any ground station: satellites in
 * order from the dish, and the station's index. null when there is none.
 * `stationsKm` holds 3 numbers per station; `links`/`active` come from buildLaserMesh.
 */
export function findRoute({ positionsKm, links, active, startKm, stationsKm }) {
  const count = active.length;
  const sink = count;
  const best = new Float64Array(count + 1).fill(Infinity);
  const prev = new Int32Array(count + 1).fill(-1);
  const done = new Uint8Array(count + 1);
  const heap = createHeap();
  const minEl = SIGNAL.minElevationDeg;
  let station = -1;

  const startDir = unit(startKm);
  for (let i = 0; i < count; i++) {
    if (!active[i]) continue;
    const s = at(positionsKm, i);
    const u = unit(s);
    if (u[0] * startDir[0] + u[1] * startDir[1] + u[2] * startDir[2] < VIEW_COS) continue;
    if (elevationDeg(startKm, s) < minEl) continue;
    best[i] = dist(s, startKm);
    heap.push(best[i], i);
  }

  const stations = [];
  for (let g = 0; g < stationsKm.length / 3; g++) {
    const p = at(stationsKm, g);
    stations.push({ p, dir: unit(p) });
  }

  while (heap.size) {
    const u = heap.pop();
    const d = heap.last;
    if (done[u] || d > best[u]) continue;
    done[u] = 1;
    if (u === sink) break;
    const s = at(positionsKm, u);
    // Down to a station, if one sees this satellite.
    const sd = unit(s);
    for (let g = 0; g < stations.length; g++) {
      const { p, dir } = stations[g];
      if (sd[0] * dir[0] + sd[1] * dir[1] + sd[2] * dir[2] < VIEW_COS) continue;
      if (elevationDeg(p, s) < minEl) continue;
      const c = d + dist(s, p);
      if (c < best[sink]) {
        best[sink] = c;
        prev[sink] = u;
        station = g;
        heap.push(c, sink);
      }
    }
    // Or on along a laser link that still holds.
    for (let k = 0; k < 3; k++) {
      const v = links[3 * u + k];
      if (v < 0 || done[v] || !active[v]) continue;
      const t = at(positionsKm, v);
      if (!linkOk(s, t)) continue;
      const c = d + dist(s, t);
      if (c < best[v]) {
        best[v] = c;
        prev[v] = u;
        heap.push(c, v);
      }
    }
  }
  if (!done[sink]) return null;
  const sats = [];
  for (let i = prev[sink]; i >= 0; i = prev[i]) sats.push(i);
  return { sats: sats.reverse(), station };
}

/**
 * Whether a route found earlier still works with the satellites where they are
 * now: both ends still see their satellite high enough, every laser link holds.
 */
export function routeHolds({ sats, station }, { positionsKm, startKm, stationsKm }) {
  const p = sats.map((i) => at(positionsKm, i));
  if (elevationDeg(startKm, p[0]) < SIGNAL.minElevationDeg) return false;
  if (elevationDeg(at(stationsKm, station), p[p.length - 1]) < SIGNAL.minElevationDeg) return false;
  for (let k = 0; k + 1 < p.length; k++) if (!linkOk(p[k], p[k + 1])) return false;
  return true;
}

const straight = (kind, from, to) => {
  const km = dist(from, to);
  return { kind, km, ms: (km / SIGNAL.cKmS) * 1000, points: [from, to] };
};

/** The route as legs: up, one per laser hop, down, then the fibre on the ground (an estimate). */
export function routeLegs({ sats, station }, { positionsKm, startKm, stationsKm, destKm }) {
  const p = sats.map((i) => at(positionsKm, i));
  const g = at(stationsKm, station);
  const legs = [straight('up', startKm, p[0])];
  for (let k = 0; k + 1 < p.length; k++) legs.push(straight('laser', p[k], p[k + 1]));
  legs.push(straight('down', p[p.length - 1], g));
  const km = SIGNAL.fibreFactor * greatCircleKm(g, destKm);
  legs.push({
    kind: 'fibre',
    km,
    ms: (km / (SIGNAL.cKmS * SIGNAL.fibreSpeedFraction)) * 1000,
    points: greatCirclePoints(g, destKm, FIBRE_POINTS, FIBRE_LIFT_KM),
  });
  return legs;
}

export function totalMs(legs) {
  return legs.reduce((sum, l) => sum + l.ms, 0);
}

/** Where the signal is `ms` after it left the dish (held at the ends). */
export function pulseAt(legs, ms) {
  let t = Math.max(0, ms);
  for (const leg of legs) {
    if (t > leg.ms && leg !== legs[legs.length - 1]) {
      t -= leg.ms;
      continue;
    }
    const f = leg.ms > 0 ? Math.min(1, t / leg.ms) : 1;
    const pts = leg.points;
    const lengths = [];
    let total = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      lengths.push(dist(pts[k], pts[k + 1]));
      total += lengths[k];
    }
    let along = f * total;
    for (let k = 0; k < lengths.length; k++) {
      if (along <= lengths[k] || k === lengths.length - 1) {
        const w = lengths[k] > 0 ? Math.min(1, along / lengths[k]) : 1;
        const a = pts[k], b = pts[k + 1];
        return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
      }
      along -= lengths[k];
    }
  }
  return legs.length ? [...legs[0].points[0]] : [0, 0, 0];
}
