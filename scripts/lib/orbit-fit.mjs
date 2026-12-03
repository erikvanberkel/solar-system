// Fits a moon's mean orbit (src/astro/moonOrbits.js) to positions and speeds,
// such as JPL Horizons gives: the plane and size come from JPL's table, the
// shape from the table or the states themselves (fitBestShape), and the fit
// finds the timing. Positions km, speeds km/s, GM km³/s², times in days.
import { orbitFrame, orbitOffsetKm } from '../../src/astro/moonOrbits.js';
import { J2000_JD } from '../../src/astro/time.js';

const RAD = 180 / Math.PI;
const YEAR_DAYS = 365.25;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const wrap360 = (deg) => ((deg % 360) + 360) % 360;
const even = (xs) => xs.filter((_, k) => k % 2 === 0);
const round = (x, digits) => Number(x.toFixed(digits));

/** Angle from a to b turning about the unit axis n, radians. */
const angleAbout = (a, b, n) => Math.atan2(dot(n, cross(a, b)), dot(a, b));

/**
 * Node, closest point and mean longitude (degrees, each in [0, 360)) of the
 * Kepler orbit through a position r and speed v, measured in the given
 * reference plane's axes (from orbitFrame). Where the orbit lies flat in the
 * plane the node is 0; the eccentricity is the state's own.
 */
export function anglesFromState({ r, v }, frame, gm) {
  const inFrame = (u) => [dot(u, frame.x), dot(u, frame.y), dot(u, frame.z)];
  const R = inFrame(r), V = inFrame(v);
  const h = cross(R, V);
  const hLen = len(h);
  const axis = h.map((c) => c / hLen);
  const nodeLine = [-h[1], h[0], 0]; // ẑ × h
  const flat = len(nodeLine) < 1e-9 * hLen;
  const node = flat ? 0 : Math.atan2(nodeLine[1], nodeLine[0]);
  const from = flat ? [1, 0, 0] : nodeLine;
  const ev = cross(V, h).map((c, k) => c / gm - R[k] / len(R)); // toward the closest point, length e
  const e = len(ev);
  const trueLon = node + angleAbout(from, R, axis);
  const peri = node + angleAbout(from, ev, axis);
  const nu = trueLon - peri;
  const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
  const M = E - e * Math.sin(E);
  return { nodeDeg: wrap360(node * RAD), periDeg: wrap360(peri * RAD), lonDeg: wrap360((peri + M) * RAD) };
}

/**
 * Angles (degrees) made continuous by adding whole turns: in time order, each
 * is predicted from the one before at the current rate (seedRate, degrees per
 * day, until six are done; then the slope of the last six) and the turn that
 * lands nearest the prediction is kept. Returned in the order given.
 */
export function unwrap(valuesDeg, timesDays, seedRate) {
  const order = valuesDeg.map((_, k) => k).sort((a, b) => timesDays[a] - timesDays[b]);
  const out = new Array(valuesDeg.length);
  const ts = [], vs = [];
  for (const k of order) {
    let value = valuesDeg[k];
    const n = vs.length;
    if (n > 0) {
      const rate = n >= 6 ? fitLine(ts.slice(-6), vs.slice(-6)).rate : seedRate;
      const guess = vs[n - 1] + rate * (timesDays[k] - ts[n - 1]);
      value += 360 * Math.round((guess - value) / 360);
    }
    out[k] = value;
    ts.push(timesDays[k]);
    vs.push(value);
  }
  return out;
}

/** Solves the square system A x = b by Gaussian elimination with partial pivoting. */
function solve(A, b) {
  const m = A.map((row, k) => [...row, b[k]]);
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = c + 1; r < n; r++) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let k = r + 1; k < n; k++) s -= m[r][k] * x[k];
    x[r] = s / m[r][r];
  }
  return x;
}

/**
 * Least squares of ys (degrees) against days ds: a straight line, plus a sine
 * wave when a period is given. Returns the line's value at d = 0 and its rate,
 * the wave as [amplitude, period, phase degrees] (see orbitAnglesAt), and the
 * rms of what is left.
 */
function fitLine(ds, ys, periodDays = 0) {
  const n = ds.length;
  const mid = ds.reduce((s, d) => s + d, 0) / n;
  const span = Math.max(...ds.map((d) => Math.abs(d - mid))) || 1;
  const columns = [ds.map(() => 1), ds.map((d) => (d - mid) / span)]; // scaled so the solve stays exact
  if (periodDays) {
    const w = (2 * Math.PI) / periodDays;
    columns.push(ds.map((d) => Math.sin(w * d)), ds.map((d) => Math.cos(w * d)));
  }
  const A = columns.map((p) => columns.map((q) => p.reduce((s, x, k) => s + x * q[k], 0)));
  const c = solve(A, columns.map((p) => p.reduce((s, x, k) => s + x * ys[k], 0)));
  const residual = ys.map((y, k) => y - columns.reduce((s, col, j) => s + c[j] * col[k], 0));
  const rate = c[1] / span;
  return {
    at0: c[0] - rate * mid,
    rate,
    wave: periodDays ? [Math.hypot(c[2], c[3]), periodDays, wrap360(Math.atan2(c[3], c[2]) * RAD)] : null,
    rms: Math.sqrt(residual.reduce((s, x) => s + x * x, 0) / n),
  };
}

/** The x between lo and hi where f, with a single dip there, is least (golden-section search). */
function lowestBetween(f, lo, hi) {
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 60; k++) {
    const a = hi - g * (hi - lo), b = lo + g * (hi - lo);
    if (f(a) < f(b)) hi = b;
    else lo = a;
  }
  return (lo + hi) / 2;
}

/**
 * The mean longitude's line, as [{ lon, wobble: null }], and, if a straight
 * line leaves over 0.5° and a sine wave of 2 to 150 years takes away at least
 * half of that, also the line with the wave. Its period is found among 200
 * spaced evenly in log, 2% apart, then pinned down between the neighbours of
 * the best: a wave even 1% off its period drifts out of step over the years fitted.
 */
function fitLongitude(ds, lons) {
  const line = fitLine(ds, lons);
  const plain = { lon: [wrap360(line.at0), line.rate], wobble: null };
  if (line.rms <= 0.5) return [plain];
  const [shortest, longest] = [Math.log(2 * YEAR_DAYS), Math.log(150 * YEAR_DAYS)];
  const logPeriods = Array.from({ length: 200 }, (_, k) => shortest + ((longest - shortest) * k) / 199);
  const rmsAt = (logPeriod) => fitLine(ds, lons, Math.exp(logPeriod)).rms;
  const tried = logPeriods.map(rmsAt);
  const k = tried.indexOf(Math.min(...tried));
  const pinned = lowestBetween(rmsAt, logPeriods[Math.max(0, k - 1)], logPeriods[Math.min(199, k + 1)]);
  const wave = fitLine(ds, lons, Math.exp(rmsAt(pinned) < tried[k] ? pinned : logPeriods[k]));
  return wave.rms <= line.rms / 2 ? [plain, { lon: [wrap360(wave.at0), wave.rate], wobble: wave.wave }] : [plain];
}

/**
 * A turning angle's line, trying the seed rate's magnitude both ways round and
 * keeping the better fit. Samples evenly spaced cannot tell a fast turn from
 * its alias (−93° every 30 days looks just like +267°): both fit equally well,
 * and then the rate nearer the seed's size is kept.
 */
function fitTurning(ds, valuesDeg, seedRate) {
  const [a, b] = [seedRate, -seedRate].map((rate) => fitLine(even(ds), even(unwrap(valuesDeg, ds, rate))));
  const offSeed = (fit) => Math.abs(Math.abs(fit.rate) - seedRate);
  const aBetter = Math.abs(a.rms - b.rms) < 1e-6 ? offSeed(a) <= offSeed(b) : a.rms < b.rms;
  const best = aBetter ? a : b;
  return [wrap360(best.at0), best.rate];
}

/**
 * Fits an orbit to samples [{ jd, r, v }] (planet-relative, ecliptic J2000)
 * whose reference plane, size, shape and tilt are given. Seeds are rates in
 * degrees per day without sign (0 when unknown). The even-numbered samples are
 * fitted; the odd-numbered ones are held back to measure the result: the
 * largest and the rms angle between orbit and sample, seen from the planet.
 *
 * The held-back samples also decide whether a wobble found in the fitted ones
 * is real. A swing faster than the samples, seen every 60 days, can pass for a
 * slow wave (the Sun's pull on an outer moon, Charon's on Pluto's small moons);
 * a real wave also holds at the dates in between. So the wave is kept only
 * where its rms error there is the smaller.
 */
export function fitOrbit({ samples, pole, aKm, e, iDeg, gm, seed }) {
  const frame = orbitFrame(pole);
  const angles = samples.map((s) => anglesFromState(s, frame, gm));
  const ds = samples.map((s) => s.jd - J2000_JD);
  const lons = unwrap(angles.map((a) => a.lonDeg), ds, seed.lon);
  const node = iDeg > 0.1 && iDeg < 179.9 ? fitTurning(ds, angles.map((a) => a.nodeDeg), seed.node) : [0, 0];
  const peri = e > 0.002 ? fitTurning(ds, angles.map((a) => a.periDeg), seed.peri) : [0, 0];
  const heldBack = samples.filter((_, k) => k % 2 === 1);
  const fits = fitLongitude(even(ds), even(lons)).map(({ lon, wobble }) => {
    const orbit = { pole, aKm, e, iDeg, node, peri, lon, wobble };
    const errs = heldBack.map(({ jd, r }) => {
      const p = orbitOffsetKm(orbit, jd);
      return Math.acos(Math.min(1, Math.max(-1, dot(p, r) / (len(p) * len(r))))) * RAD;
    });
    return {
      orbit,
      maxErrDeg: Math.max(...errs),
      rmsErrDeg: Math.sqrt(errs.reduce((s, x) => s + x * x, 0) / errs.length),
    };
  });
  return fits.reduce((best, fit) => (fit.rmsErrDeg < best.rmsErrDeg ? fit : best));
}

/**
 * The shape the fitted (even-numbered) samples have on average: eccentricity,
 * and tilt from the reference plane's unit pole in degrees.
 */
function averageShape(samples, pole, gm) {
  const fitted = even(samples);
  let eSum = 0, iSum = 0;
  for (const { r, v } of fitted) {
    const h = cross(r, v);
    eSum += len(cross(v, h).map((c, k) => c / gm - r[k] / len(r)));
    iSum += Math.acos(Math.min(1, Math.max(-1, dot(h, pole) / len(h)))) * RAD;
  }
  return { e: eSum / fitted.length, iDeg: iSum / fitted.length };
}

/**
 * fitOrbit twice: with the table's shape (e, iDeg) and with the shape the
 * fitted samples have on average (e to 4 decimals, iDeg to 2). The one with
 * the smaller largest error at the held-back dates is kept, the table's on a
 * tie; `shapeFrom` says which. Some outer moons keep far from the table's shape
 * in these years (the Sun pulls them about); for others the speeds mislead the
 * average (Pluto's small moons, seen from a Pluto that Charon swings about).
 */
export function fitBestShape({ samples, pole, aKm, e, iDeg, gm, seed }) {
  const table = { ...fitOrbit({ samples, pole, aKm, e, iDeg, gm, seed }), shapeFrom: 'table' };
  const shape = averageShape(samples, pole, gm);
  if (!(shape.e < 1)) return table; // unbound on average: no shape to try
  const average = fitOrbit({ samples, pole, aKm, e: round(shape.e, 4), iDeg: round(shape.iDeg, 2), gm, seed });
  return average.maxErrDeg < table.maxErrDeg ? { ...average, shapeFrom: 'average' } : table;
}
