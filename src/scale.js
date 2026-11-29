// The two scale modes and the animated switch between them.
// t = 0: Viewable (true planet sizes, compressed distances, shrunken Sun).
// t = 1: True scale. Every quantity is interpolated in log space.
import { AU_KM } from './astro/ephemeris.js';
import { MAX_FRAME_DT } from './astro/time.js';

export const RE_KM = 6371;
export const SUN_RADIUS_KM = 695700;
export const MOON_MEAN_DISTANCE_KM = 384400;
const NEPTUNE_APHELION_KM = 30.33 * AU_KM;

export const VIEWABLE = {
  sunRadiusKm: 25 * RE_KM,
  k: 52 * RE_KM,
  p: 0.6,
  moonDistanceKm: 5.5 * RE_KM,
};

export function lerpLog(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t);
}

export function smoothstep(e0, e1, x) {
  const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return u * u * (3 - 2 * u);
}

/** Heliocentric distance as shown at scale parameter t. */
export function mapHeliocentricDistance(dKm, t) {
  if (dKm <= 0) return 0;
  const viewable = VIEWABLE.sunRadiusKm + VIEWABLE.k * Math.pow(dKm / AU_KM, VIEWABLE.p);
  return lerpLog(viewable, dKm, t);
}

/** Heliocentric vector mapped to scale t, keeping its direction. */
export function mapHeliocentric(v, t) {
  const d = Math.hypot(v[0], v[1], v[2]);
  if (d === 0) return [0, 0, 0];
  const f = mapHeliocentricDistance(d, t) / d;
  return [v[0] * f, v[1] * f, v[2] * f];
}

const CLEAR_HALF_RADII = 10; // the clearance is halfway between its two limits this many radii out
const CLEAR_FADE_KM = [1 * AU_KM, 6 * AU_KM]; // true distance over which a planet's influence dies away

/**
 * Like mapHeliocentric, for a point that passes close to planets (a spacecraft).
 * The viewable scale squeezes distances from the Sun about a thousandfold but
 * keeps planets full size, so a flyby mapped the plain way would run through
 * the planet. Around each anchor `{ posKm, radiusKm, clearRadii: [min, max] }`
 * (true heliocentric position) the point is therefore held clear of the planet:
 * it is shown at least `min` planet radii from the centre at the surface,
 * rising toward `max` farther out, in its true direction from the planet. The
 * shown distance still shrinks all the way in and grows all the way out, so a
 * flyby reads as a swing past the planet. A few AU away the plain mapping is
 * back in full. At t = 1 the result is the point itself.
 */
export function mapNearPlanets(p, t, anchors) {
  const base = mapHeliocentric(p, t);
  if (t >= 1) return base;
  const viewable = t <= 0 ? base : mapHeliocentric(p, 0);
  const shift = [0, 0, 0];
  let total = 0;
  for (const a of anchors) {
    const rel = [p[0] - a.posKm[0], p[1] - a.posKm[1], p[2] - a.posKm[2]];
    const r = Math.hypot(rel[0], rel[1], rel[2]);
    if (r === 0 || r >= CLEAR_FADE_KM[1]) continue;
    const [lo, hi] = a.clearRadii;
    const fade = 1 - smoothstep(Math.log(CLEAR_FADE_KM[0]), Math.log(CLEAR_FADE_KM[1]), Math.log(r));
    const clear = a.radiusKm * (lo + ((hi - lo) * r) / (r + CLEAR_HALF_RADII * a.radiusKm)) * fade;

    // In the viewable scale: where the plain mapping puts the point relative to the planet.
    const planet0 = mapHeliocentric(a.posKm, 0);
    const out = [viewable[0] - planet0[0], viewable[1] - planet0[1], viewable[2] - planet0[2]];
    const h = Math.hypot(out[0], out[1], out[2]);
    const ratio = h > 0 ? clear / h : Infinity;
    const shown0 = Math.hypot(h, clear);
    // Direction: the true one where the clearance dominates, the plain mapping's where it does not.
    const w = smoothstep(0, 1, ratio);
    const dir = [0, 1, 2].map((k) => (h > 0 ? ((1 - w) * out[k]) / h : 0) + (w * rel[k]) / r);

    // At scale t: from the viewable picture toward the true offset.
    const shown = lerpLog(shown0, r, t);
    for (let k = 0; k < 3; k++) dir[k] = (1 - t) * dir[k] + (t * rel[k]) / r;
    const dl = Math.hypot(dir[0], dir[1], dir[2]);
    const planet = t <= 0 ? planet0 : mapHeliocentric(a.posKm, t);
    const strength = smoothstep(0, 0.25, ratio);
    const weight = Math.min(1e12, ratio * ratio) + 1e-12;
    for (let k = 0; k < 3; k++) shift[k] += weight * strength * (planet[k] + (dir[k] / dl) * shown - base[k]);
    total += weight;
  }
  if (total === 0) return base;
  return [base[0] + shift[0] / total, base[1] + shift[1] / total, base[2] + shift[2] / total];
}

const NEAR_EARTH_KM = [8000, 380000];

/**
 * Geocentric offset (km) as shown at scale t, for a spacecraft that leaves
 * Earth: true distance close in, so it starts clear of the planet; from just
 * inside the Moon's orbit outward, squeezed by the same factor as the Moon.
 * Between the two the factor blends in log distance, gently enough that the
 * shown distance still grows all the way out.
 */
export function mapNearEarth(v, t) {
  const r = Math.hypot(v[0], v[1], v[2]);
  if (r === 0 || t >= 1) return [v[0], v[1], v[2]];
  const w = smoothstep(Math.log(NEAR_EARTH_KM[0]), Math.log(NEAR_EARTH_KM[1]), Math.log(r));
  const f = Math.pow(moonOffsetFactor(t), w);
  return [v[0] * f, v[1] * f, v[2] * f];
}

export function sunRadiusKm(t) {
  return lerpLog(VIEWABLE.sunRadiusKm, SUN_RADIUS_KM, t);
}

/** Factor applied to the geocentric Moon vector. */
export function moonOffsetFactor(t) {
  return lerpLog(VIEWABLE.moonDistanceKm / MOON_MEAN_DISTANCE_KM, 1, t);
}

export function systemExtentKm(t) {
  return mapHeliocentricDistance(NEPTUNE_APHELION_KM, t);
}

/**
 * New camera distance after one scale step. Close to the focused body it keeps
 * the body's on-screen size; far out it keeps the whole system framed; between
 * the two it blends in log space.
 */
export function cameraDistanceAfterScaleStep({ distanceKm, focusRadiusBefore, focusRadiusAfter, extentBefore, extentAfter }) {
  const span = Math.log(extentBefore / focusRadiusBefore);
  const x = span > 0 ? Math.min(1, Math.max(0, Math.log(distanceKm / focusRadiusBefore) / span)) : 1;
  // Thresholds keep the Sun's own framing (≈3.5 R, x ≈ 0.44 because the Sun is
  // large relative to the viewable system) in the pure close-up regime.
  const w = smoothstep(0.5, 0.9, x);
  const lnD =
    Math.log(distanceKm) +
    (1 - w) * Math.log(focusRadiusAfter / focusRadiusBefore) +
    w * Math.log(extentAfter / extentBefore);
  return Math.exp(lnD);
}

export function createScaleAnimator({ duration = 3 } = {}) {
  let progress = 0;
  let target = 0;
  return {
    get t() {
      return smoothstep(0, 1, progress);
    },
    get target() {
      return target;
    },
    get animating() {
      return progress !== target;
    },
    toggle() {
      target = target === 1 ? 0 : 1;
    },
    set(value) {
      target = value ? 1 : 0;
    },
    tick(dt) {
      const step = Math.min(dt, MAX_FRAME_DT) / duration;
      progress = target > progress ? Math.min(target, progress + step) : Math.max(target, progress - step);
      return this.t;
    },
  };
}

/**
 * Re-maps a point already mapped at scale tFrom (heliocentric, km) to scale tTo,
 * by inverting the monotonic distance mapping (bisection in log space).
 */
export function remapHeliocentric(v, tFrom, tTo) {
  const d = Math.hypot(v[0], v[1], v[2]);
  if (d === 0) return [0, 0, 0];
  let lo = Math.log(1), hi = Math.log(1e12);
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (mapHeliocentricDistance(Math.exp(mid), tFrom) < d) lo = mid;
    else hi = mid;
  }
  const f = mapHeliocentricDistance(Math.exp((lo + hi) / 2), tTo) / d;
  return [v[0] * f, v[1] * f, v[2] * f];
}
