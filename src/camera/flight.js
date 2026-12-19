// Camera flight math: where the camera's focus point, distance and viewing
// direction are at each moment of a flight from the current view to a body.
// Distances are interpolated in log space with a rise in the middle, which
// gives the "zoom out, travel, zoom in" feel on long hops.
import { MAX_FRAME_DT } from '../astro/time.js';

const lenOf = (v) => Math.hypot(v[0], v[1], v[2]);
const norm = (v) => {
  const l = lenOf(v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Rotate v about unit axis k by angle a (Rodrigues). */
function rotate(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const kxv = cross(k, v);
  const kdv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  return [0, 1, 2].map((i) => v[i] * c + kxv[i] * s + k[i] * kdv * (1 - c));
}

export function easeInOutCubic(u) {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function flightDuration(separationKm, d0Km, d1Km) {
  const ratio = Math.max(1, separationKm / Math.max(d0Km, d1Km));
  return Math.min(4.5, Math.max(2, 2 + 0.6 * Math.log10(ratio)));
}

/** Camera distance at eased progress s ∈ [0, 1]. */
export function flightDistance(s, d0, d1, separation) {
  if (s <= 0) return d0;
  if (s >= 1) return d1;
  const l0 = Math.log(d0), l1 = Math.log(d1);
  const h = Math.max(0, Math.log(0.9 * separation) - (l0 + l1) / 2);
  return Math.exp(l0 + (l1 - l0) * s + h * Math.sin(Math.PI * s));
}

/** Spherical interpolation between unit vectors; opposite vectors turn about +Y. */
export function slerpDir(a, b, s) {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const theta = Math.acos(d);
  if (theta < 1e-9) return [...a];
  let axis = cross(a, b);
  if (lenOf(axis) < 1e-9) {
    axis = cross(a, [0, 1, 0]);
    if (lenOf(axis) < 1e-9) axis = cross(a, [1, 0, 0]);
  }
  return norm(rotate(a, norm(axis), theta * s));
}

/** Viewing direction (from body toward camera) that shows a lit, gibbous body. */
export function arrivalDirection(towardSun) {
  const flat = lenOf([towardSun[0], 0, towardSun[2]]) > 1e-9 ? norm([towardSun[0], 0, towardSun[2]]) : [1, 0, 0];
  const h = rotate(flat, [0, 1, 0], (35 * Math.PI) / 180);
  const e = (15 * Math.PI) / 180;
  return norm([h[0] * Math.cos(e), Math.sin(e), h[2] * Math.cos(e)]);
}

/**
 * Viewing direction (from body toward camera) a set angle round the body's pole
 * from the Sun, at a set latitude: `{ fromSunDeg, latitudeDeg }`.
 */
export function arrivalFromSun(towardSun, pole, { fromSunDeg, latitudeDeg }) {
  const k = towardSun[0] * pole[0] + towardSun[1] * pole[1] + towardSun[2] * pole[2];
  const noon = norm([0, 1, 2].map((i) => towardSun[i] - k * pole[i]));
  const h = rotate(noon, pole, (fromSunDeg * Math.PI) / 180);
  const e = (latitudeDeg * Math.PI) / 180;
  return norm([0, 1, 2].map((i) => Math.cos(e) * h[i] + Math.sin(e) * pole[i]));
}

export function createFlight({ from, toDistanceKm, toDir, separationKm }) {
  return {
    from: { originKm: [...from.originKm], distanceKm: from.distanceKm, dir: [...from.dir] },
    toDistanceKm,
    toDir: [...toDir],
    separationKm,
    duration: flightDuration(separationKm, from.distanceKm, toDistanceKm),
    elapsed: 0,
  };
}

export function advanceFlight(flight, dt) {
  flight.elapsed = Math.min(flight.duration, flight.elapsed + Math.min(dt, MAX_FRAME_DT));
}

/** Current state of the flight; the target position is read live each frame. */
export function sampleFlight(flight, targetPosKm) {
  const u = Math.min(1, flight.elapsed / flight.duration);
  const s = easeInOutCubic(u);
  const o = flight.from.originKm;
  const originKm = u >= 1 ? [...targetPosKm] : [0, 1, 2].map((i) => o[i] + (targetPosKm[i] - o[i]) * s);
  return {
    originKm,
    distanceKm: flightDistance(s, flight.from.distanceKm, flight.toDistanceKm, flight.separationKm),
    dir: slerpDir(flight.from.dir, flight.toDir, s),
    done: u >= 1,
  };
}

const CRATER_DEPTH = 0.98; // a target this share of a body's radius from its centre, or more, is on its ground

/**
 * Moves a camera position (km) out of any sphere it is inside, to `factor`
 * times that sphere's radius, along the line from the sphere's centre.
 * Continuous, so flights bend smoothly around bodies instead of through them.
 * Given the flight's target (km), a sphere the target skims, nearer than
 * `factor` radii, keeps the camera out only to the target's own distance, so
 * a space station or a spacecraft diving past a planet can still be reached.
 * So can a target a little under the sphere: the floor of a crater sunk into
 * a planet's globe.
 */
export function pushOutside(pointKm, spheres, factor = 1.1, targetKm = null) {
  let p = [...pointKm];
  for (const { centerKm: c, radiusKm } of spheres) {
    const v = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const d = lenOf(v);
    let min = radiusKm * factor;
    if (targetKm) {
      // A target skimming the body (within the margin, or just under its surface) is reached at its own height.
      const t = lenOf([targetKm[0] - c[0], targetKm[1] - c[1], targetKm[2] - c[2]]);
      if (t > CRATER_DEPTH * radiusKm) min = Math.min(min, t);
    }
    if (d >= min) continue;
    const u = d > 1e-9 ? [v[0] / d, v[1] / d, v[2] / d] : [0, 1, 0];
    p = [c[0] + u[0] * min, c[1] + u[1] * min, c[2] + u[2] * min];
  }
  return p;
}
