// A sampled trajectory: positions and velocities at uneven times, joined by
// cubic Hermite curves so widely spaced samples still give a smooth, accurate
// path, or, for a spacecraft in orbit, by the orbit itself.

import { cross, dot, len } from './vec3.js';

const DAY_S = 86400;

/** How fast a body at p (km) moving at v (km/s) sweeps round the origin, radians per second. */
export const angularRate = ({ p, v }) => len(cross(p, v)) / dot(p, p);

/**
 * The size and shape of the closed orbit round the origin of a body at p (km)
 * moving at v (km/s), with mu the central body's GM (km³/s²): its distance r,
 * its angular momentum h, the orbit's semi-major axis a, and its eccentricity
 * e, as a number and as a vector ev toward the orbit's closest point.
 */
function orbitShape(p, v, mu) {
  const r = len(p);
  const h = cross(p, v);
  const ev = cross(v, h).map((x, k) => x / mu - p[k] / r);
  return { r, h, a: 1 / (2 / r - dot(v, v) / mu), ev, e: len(ev) };
}

/**
 * Where a body on a closed orbit around the origin is dt seconds after it was
 * at p (km) moving at v (km/s), with mu the central body's GM (km³/s²): the
 * plain two-body ellipse, solved through Kepler's equation.
 */
export function keplerState(p, v, dt, mu) {
  const { r, h, a, ev, e } = orbitShape(p, v, mu);
  const hl = len(h);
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
 * Whether the samples at offsets a and b of rows (as for createTrack) are
 * both on a closed orbit round the origin, whose GM is mu: slower than escape
 * speed for where they are. A track given arcMu joins such a pair by the orbit.
 */
function joinedByOrbit(rows, a, b, mu) {
  const closed = (o) => rows[o + 4] ** 2 + rows[o + 5] ** 2 + rows[o + 6] ** 2 < (2 * mu) / Math.hypot(rows[o + 1], rows[o + 2], rows[o + 3]);
  return mu !== undefined && closed(a) && closed(b);
}

const ARC_STEP = Math.PI / 6; // an orbit is drawn through points this far apart as seen from the body: twelve a turn

/**
 * The times (days) after a body on a closed orbit was at p (km) moving at v
 * (km/s) at which it has gone another ARC_STEP round, as seen from the origin
 * and counted from the orbit's closest point, up to `days` later. mu is the
 * central body's GM (km³/s²).
 */
function arcSteps(p, v, days, mu) {
  const { r, a, ev, e } = orbitShape(p, v, mu);
  const perDay = Math.sqrt(mu / (a * a * a)) * DAY_S; // mean motion
  // Mean anomaly at true anomaly nu, continuous over any number of turns.
  const beta = e / (1 + Math.sqrt(1 - e * e));
  const mean = (nu) => {
    const E = nu - 2 * Math.atan((beta * Math.sin(nu)) / (1 + beta * Math.cos(nu)));
    return E - e * Math.sin(E);
  };
  const nu0 = e > 1e-9 ? Math.sign(dot(p, v) || 1) * Math.acos(Math.max(-1, Math.min(1, dot(ev, p) / (e * r)))) : 0;
  const steps = [];
  for (let k = Math.floor(nu0 / ARC_STEP + 1e-9) + 1; ; k++) {
    const t = (mean(k * ARC_STEP) - mean(nu0)) / perDay;
    if (t >= days - 1e-9) return steps;
    if (t > 1e-9) steps.push(t);
  }
}

/**
 * rows: flat [jd, x, y, z, vx, vy, vz, ...] sorted by jd; km and km/s.
 * Before the first sample the track holds its first position. After the last
 * it coasts in a straight line at the last velocity, or, given orbitMu (the GM
 * of the body at the origin, km³/s²), carries on round its last orbit.
 * arcMu (the same GM): given, between two samples that are both on a closed
 * orbit round the origin the track follows that orbit, not a cubic curve: on
 * from the earlier sample and back from the later one, the two blended. A
 * sample or two an orbit is then enough, where a cubic needs a dozen, and
 * what pulls the orbit out of shape (the Sun, an engine burn) is taken up at
 * the samples. Its `times` then have the times in between to draw such an
 * orbit through as well.
 */
export function createTrack(rows, { orbitMu, arcMu } = {}) {
  const n = rows.length / 7;
  const jd = (i) => rows[7 * i];
  const start = jd(0), end = jd(n - 1);
  const posAt = (o) => [rows[o + 1], rows[o + 2], rows[o + 3]];
  const velAt = (o) => [rows[o + 4], rows[o + 5], rows[o + 6]];
  const arced = (a) => joinedByOrbit(rows, a, a + 7, arcMu);

  /** The state at time t between the samples at offsets a and a + 7, along their orbits. */
  function arcState(a, t) {
    const b = a + 7;
    const h = (rows[b] - rows[a]) * DAY_S;
    const s = ((t - rows[a]) * DAY_S) / h;
    const w = s * s * (3 - 2 * s), dw = (6 * s * (1 - s)) / h;
    const on = keplerState(posAt(a), velAt(a), (t - rows[a]) * DAY_S, arcMu);
    const back = keplerState(posAt(b), velAt(b), (t - rows[b]) * DAY_S, arcMu);
    return {
      p: [0, 1, 2].map((k) => on.p[k] + w * (back.p[k] - on.p[k])),
      v: [0, 1, 2].map((k) => on.v[k] + w * (back.v[k] - on.v[k]) + dw * (back.p[k] - on.p[k])),
    };
  }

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
      const p = posAt(o), v = velAt(o);
      if (orbitMu) return keplerState(p, v, dt, orbitMu);
      return { p: [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt], v };
    }
    const i = segment(t), a = 7 * i, b = a + 7;
    if (arced(a)) return arcState(a, t);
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

  let times = null;
  return {
    start,
    end,
    count: n,
    /** The times to draw the path through: the samples', and where it follows an orbit a dozen more each time round. */
    get times() {
      times ??= Array.from({ length: n }, (_, i) => jd(i)).flatMap((t, i) => (
        i < n - 1 && arced(7 * i) ? [t, ...arcSteps(posAt(7 * i), velAt(7 * i), jd(i + 1) - t, arcMu).map((d) => t + d)] : [t]
      ));
      return times;
    },
    state,
    at: (t) => state(t).p,
  };
}

/**
 * Drops samples from a densely sampled track (rows as for createTrack) while
 * the curve through the rest still passes within tolerance(p) km of every
 * dropped one, and no two neighbours are more than maxAngleDeg apart as seen
 * from the origin (so a path drawn straight from sample to sample stays smooth).
 * arcMu is as for createTrack: the rest are then joined by orbits where they
 * can be, and two joined by an orbit may be any angle apart.
 */
export function thinTrack(rows, { tolerance, maxAngleDeg, arcMu }) {
  const n = rows.length / 7;
  const row = (i) => rows.slice(7 * i, 7 * i + 7);
  const pos = (i) => [rows[7 * i + 1], rows[7 * i + 2], rows[7 * i + 3]];
  const cosMax = Math.cos((maxAngleDeg * Math.PI) / 180);
  const fits = (i, j) => {
    const a = pos(i), b = pos(j);
    if (!joinedByOrbit(rows, 7 * i, 7 * j, arcMu) && dot(a, b) < cosMax * Math.hypot(...a) * Math.hypot(...b)) return false;
    const curve = createTrack([...row(i), ...row(j)], { arcMu });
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
