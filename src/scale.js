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
