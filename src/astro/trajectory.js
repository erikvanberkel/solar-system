// A sampled trajectory: positions and velocities at uneven times, joined by
// cubic Hermite curves so widely spaced samples still give a smooth, accurate path.

import { cross, dot, len } from './vec3.js';

const DAY_S = 86400;

/** How fast a body at p (km) moving at v (km/s) sweeps round the origin, radians per second. */
export const angularRate = ({ p, v }) => len(cross(p, v)) / dot(p, p);

/**
 * Where a body on a closed orbit around the origin is dt seconds after it was
 * at p (km) moving at v (km/s), with mu the central body's GM (km³/s²): the
 * plain two-body ellipse, solved through Kepler's equation.
 */
export function keplerState(p, v, dt, mu) {
  const r = Math.hypot(p[0], p[1], p[2]);
  const a = 1 / (2 / r - dot(v, v) / mu);
  const h = cross(p, v);
  const hl = Math.hypot(h[0], h[1], h[2]);
  const ev = cross(v, h).map((x, k) => x / mu - p[k] / r);
  const e = Math.hypot(ev[0], ev[1], ev[2]);
  // Perifocal axes: P toward the closest point, Q a quarter turn on.
  const P = e > 1e-9 ? ev.map((x) => x / e) : p.map((x) => x / r);
  const Q = cross(h, P).map((x) => x / hl);
  const E0 = e > 1e-9 ? Math.atan2(dot(p, v) / Math.sqrt(mu * a), 1 - r / a) : 0;
  const M = E0 - e * Math.sin(E0) + Math.sqrt(mu / (a * a * a)) * dt;
  let E = M + (e > 0.8 ? Math.sign(Math.sin(M)) * 0.85 * e : 0);
  for (let i = 0; i < 50; i++) {
    const step = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-14) break;
  }
  const b = a * Math.sqrt(1 - e * e);
  const x = a * (Math.cos(E) - e), y = b * Math.sin(E);
  const rNow = a * (1 - e * Math.cos(E));
  const vx = (-Math.sqrt(mu * a) / rNow) * Math.sin(E), vy = (Math.sqrt(mu * a) / rNow) * Math.sqrt(1 - e * e) * Math.cos(E);
  return {
    p: [0, 1, 2].map((k) => x * P[k] + y * Q[k]),
    v: [0, 1, 2].map((k) => vx * P[k] + vy * Q[k]),
  };
}

/**
 * rows: flat [jd, x, y, z, vx, vy, vz, ...] sorted by jd; km and km/s.
 * Before the first sample the track holds its first position. After the last
 * it coasts in a straight line at the last velocity, or, given orbitMu (the GM
 * of the body at the origin, km³/s²), carries on round its last orbit.
 */
export function createTrack(rows, { orbitMu } = {}) {
  const n = rows.length / 7;
  const jd = (i) => rows[7 * i];
  const start = jd(0), end = jd(n - 1);

  function segment(t) {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (jd(mid) <= t) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** Position (km) and velocity (km/s) at time t. */
  function state(t) {
    if (t <= start) return { p: [rows[1], rows[2], rows[3]], v: [0, 0, 0] };
    if (t >= end) {
      const o = 7 * (n - 1), dt = (t - end) * DAY_S;
      const p = [rows[o + 1], rows[o + 2], rows[o + 3]];
      const v = [rows[o + 4], rows[o + 5], rows[o + 6]];
      if (orbitMu) return keplerState(p, v, dt, orbitMu);
      return { p: [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt], v };
    }
    const i = segment(t), a = 7 * i, b = a + 7;
    const h = (rows[b] - rows[a]) * DAY_S; // seconds
    const s = ((t - rows[a]) * DAY_S) / h;
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    const d00 = (6 * s2 - 6 * s) / h, d10 = 3 * s2 - 4 * s + 1, d01 = -d00, d11 = 3 * s2 - 2 * s;
    const p = [0, 0, 0], v = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const p0 = rows[a + 1 + k], p1 = rows[b + 1 + k], v0 = rows[a + 4 + k], v1 = rows[b + 4 + k];
      p[k] = h00 * p0 + h10 * h * v0 + h01 * p1 + h11 * h * v1;
      v[k] = d00 * p0 + d10 * v0 + d01 * p1 + d11 * v1;
    }
    return { p, v };
  }

  return {
    start,
    end,
    count: n,
    /** Sample times, for drawing the path. */
    times: Array.from({ length: n }, (_, i) => jd(i)),
    state,
    at: (t) => state(t).p,
  };
}

/**
 * Drops samples from a densely sampled track (rows as for createTrack) while
 * the curve through the rest still passes within tolerance(p) km of every
 * dropped one, and no two neighbours are more than maxAngleDeg apart as seen
 * from the origin (so a path drawn straight from sample to sample stays smooth).
 */
export function thinTrack(rows, { tolerance, maxAngleDeg }) {
  const n = rows.length / 7;
  const row = (i) => rows.slice(7 * i, 7 * i + 7);
  const pos = (i) => [rows[7 * i + 1], rows[7 * i + 2], rows[7 * i + 3]];
  const cosMax = Math.cos((maxAngleDeg * Math.PI) / 180);
  const fits = (i, j) => {
    const a = pos(i), b = pos(j);
    if (dot(a, b) < cosMax * Math.hypot(...a) * Math.hypot(...b)) return false;
    const curve = createTrack([...row(i), ...row(j)]);
    for (let k = i + 1; k < j; k++) {
      const p = pos(k), q = curve.at(rows[7 * k]);
      if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > tolerance(p)) return false;
    }
    return true;
  };
  const kept = [0];
  let i = 0;
  while (i < n - 1) {
    // Longest reach from i: double while it fits, then halve back to the edge.
    let good = i + 1, step = 1;
    while (good + step < n && fits(i, good + step)) {
      good += step;
      step *= 2;
    }
    for (step = Math.floor(step / 2); step >= 1; step = Math.floor(step / 2)) {
      if (good + step < n && fits(i, good + step)) good += step;
    }
    kept.push(good);
    i = good;
  }
  return kept.flatMap(row);
}

/** Time in [a, b] at which f is smallest (golden-section search; f must dip once). */
export function minimize(f, a, b, tolerance = 1e-7) {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a);
  let fc = f(c), fd = f(d);
  while (b - a > tolerance) {
    if (fc < fd) {
      b = d; d = c; fd = fc;
      c = b - g * (b - a); fc = f(c);
    } else {
      a = c; c = d; fc = fd;
      d = a + g * (b - a); fd = f(d);
    }
  }
  return (a + b) / 2;
}
