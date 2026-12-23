// A rover's drive: where it stands at a given time, along its route over the ground.
// Pure maths, no rendering. The data comes from data/<rover>.json (made by scripts/fetch-rover.mjs):
// waypoints [sol, startJd, endJd, alongM, odometerM, elevM, headingDeg] and a route
// of lat/lon points with the distance along the route at each.

import { solAt } from './marsTime.js';

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

// Index of the last item in `arr` (read by `key`) that is <= x, or -1 if none.
export function lastAtOrBefore(arr, key, x) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(arr[mid]) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/**
 * Builds a drive from the data's `drive` and `site = { latDeg, lonDeg, landingJd }`.
 * Returns { waypoints, landingJd, endJd, placeAt(jd, { smooth }), odometerAt(jd), elevAt(jd), solAt(jd) }.
 */
export function createDrive(drive, site) {
  const { waypoints, path, pathAlongM } = drive;
  const last = waypoints.length - 1;
  const nSeg = pathAlongM.length - 1;
  const startOf = (w) => w[1];
  const endOf = (w) => w[2];
  const ALONG = 3;

  // The route segment that `along` metres falls on (the first or last one at the ends).
  function segmentAt(along) {
    let lo = 0;
    let hi = nSeg;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pathAlongM[mid] <= along) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  // Distance along the route when the rover is driving: it moves to waypoint k
  // within [startJd, endJd] of k, and stands otherwise.
  function alongStepwise(jd) {
    const k = lastAtOrBefore(waypoints, startOf, jd);
    if (k < 0) return waypoints[0][ALONG];
    const w = waypoints[k];
    if (k === 0 || jd >= w[2]) return w[ALONG];
    const from = waypoints[k - 1][ALONG];
    return from + (w[ALONG] - from) * ((jd - w[1]) / (w[2] - w[1]));
  }

  // Distance along the route when gliding: even pace from each waypoint's end to the next one's.
  function alongSmooth(jd) {
    const k = lastAtOrBefore(waypoints, endOf, jd);
    if (k < 0) return waypoints[0][ALONG];
    if (k === last) return waypoints[last][ALONG];
    const a = waypoints[k];
    const b = waypoints[k + 1];
    const span = b[2] - a[2];
    return span > 0 ? a[ALONG] + (b[ALONG] - a[ALONG]) * ((jd - a[2]) / span) : b[ALONG];
  }

  function placeAt(jd, { smooth = false } = {}) {
    const alongM = smooth ? alongSmooth(jd) : alongStepwise(jd);
    const i = segmentAt(alongM);
    const a0 = pathAlongM[i];
    const span = pathAlongM[i + 1] - a0;
    let f = span > 0 ? (alongM - a0) / span : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const lat0 = path[2 * i];
    const lon0 = path[2 * i + 1];
    const lat1 = path[2 * i + 2];
    const lon1 = path[2 * i + 3];
    // Bearing of the segment, clockwise from north (east of north).
    const dLon = (lon1 - lon0) * RAD;
    const p0 = lat0 * RAD;
    const p1 = lat1 * RAD;
    const headingDeg =
      Math.atan2(Math.sin(dLon) * Math.cos(p1), Math.cos(p0) * Math.sin(p1) - Math.sin(p0) * Math.cos(p1) * Math.cos(dLon)) * DEG;
    return { latDeg: lat0 + (lat1 - lat0) * f, lonDeg: lon0 + (lon1 - lon0) * f, headingDeg, alongM };
  }

  // The latest waypoint reached (by its end) at jd; the landing before that.
  const reached = (jd) => waypoints[Math.max(0, lastAtOrBefore(waypoints, endOf, jd))];

  return {
    waypoints,
    /** The route's points (lat, lon pairs) and the distance along it at each, metres. */
    route: { path, pathAlongM },
    landingJd: site.landingJd,
    endJd: waypoints[last][2],
    placeAt,
    odometerAt: (jd) => reached(jd)[4],
    elevAt: (jd) => reached(jd)[5],
    solAt: (jd) => solAt(jd, site),
  };
}
