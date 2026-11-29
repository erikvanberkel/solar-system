// A sampled trajectory: positions and velocities at uneven times, joined by
// cubic Hermite curves so widely spaced samples still give a smooth, accurate path.

const DAY_S = 86400;

/**
 * rows: flat [jd, x, y, z, vx, vy, vz, ...] sorted by jd; km and km/s.
 * Before the first sample the track holds its first position; after the last
 * it coasts in a straight line at the last velocity.
 */
export function createTrack(rows) {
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
      const v = [rows[o + 4], rows[o + 5], rows[o + 6]];
      return { p: [rows[o + 1] + v[0] * dt, rows[o + 2] + v[1] * dt, rows[o + 3] + v[2] * dt], v };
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
