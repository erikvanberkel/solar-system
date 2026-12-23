// The two scale modes and the animated switch between them.
// t = 0: Viewable (true planet sizes, compressed distances, shrunken Sun).
// t = 1: True scale. Every quantity is interpolated in log space.
import { AU_KM } from './astro/ephemeris.js';
import { MAX_FRAME_DT } from './astro/time.js';

export const RE_KM = 6371; // Earth's mean radius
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

export const SATURN_RADIUS_KM = 60268;
const SATURN_SYSTEM = {
  trueWithinKm: 3.5 * SATURN_RADIUS_KM, // out past the rings and Enceladus
  squeezedFromKm: 20 * SATURN_RADIUS_KM, // Titan's orbit and beyond: ...
  factor: 0.4, // ... at this fraction of the distance, ...
  slowFromKm: 5 * SATURN_RADIUS_KM, // ... and from here growing ever more slowly,
  slowKm: 1.2 * SATURN_RADIUS_KM, // by this much for every e-fold
};

/**
 * Saturn's system in the viewable scale: how far from Saturn's centre a point
 * at true distance r (km) is shown. True out past the rings and Enceladus, so
 * dives between the rings and the planet are shown as they were; then
 * squeezed, Titan's orbit to under half its size; farther out the distance
 * grows ever more slowly (with the logarithm), so even a point an AU away is
 * shown near the planet. It always grows with the true distance, so orbits
 * keep their order. A planet anchor's `shownKm` (see mapNearPlanets).
 */
export function saturnSystemDistanceKm(r) {
  const { trueWithinKm, squeezedFromKm, factor, slowFromKm, slowKm } = SATURN_SYSTEM;
  const squeezed = r * Math.pow(factor, smoothstep(Math.log(trueWithinKm), Math.log(squeezedFromKm), Math.log(r)));
  return slowBeyond(squeezed, slowFromKm, slowKm);
}

/** A distance d (km) as is up to fromKm, and beyond it growing ever more slowly: by perEfoldKm for every e-fold. */
const slowBeyond = (d, fromKm, perEfoldKm) => (d <= fromKm ? d : fromKm + perEfoldKm * Math.log1p((d - fromKm) / perEfoldKm));

export const PLUTO_RADIUS_KM = 1188.3;
const PLUTO_SYSTEM = {
  trueWithinKm: 60000, // out past Charon's orbit and New Horizons' pass behind Pluto, ...
  slowKm: 20000, // ... then growing by this much for every e-fold
};

/**
 * Pluto's system in the viewable scale: how far from Pluto's centre a point at
 * true distance r (km) is shown. True out past Charon and the minutes Pluto hid
 * the Sun from New Horizons, so the flyby is shown as it was; farther out the
 * distance grows ever more slowly (with the
 * logarithm), so even a point an AU away is shown near Pluto. A planet anchor's
 * `shownKm` (see mapNearPlanets).
 */
export const plutoSystemDistanceKm = (r) => slowBeyond(r, PLUTO_SYSTEM.trueWithinKm, PLUTO_SYSTEM.slowKm);

/** A system true out to trueWithinKm, then growing ever more slowly: by slowKm for every e-fold. */
const squeezed = (trueWithinKm, slowKm) => (r) => slowBeyond(r, trueWithinKm, slowKm);

// The planets whose surroundings have a scale of their own in the viewable
// scale. Jupiter's, Uranus's and Neptune's moons reach millions of km out, so
// each of these systems is true out past the moons that matter, then grows
// ever more slowly. Mercury has no moons, but had a spacecraft in orbit.
const SYSTEMS = {
  mercury: squeezed(20000, 5000), // MESSENGER's whole orbit stays true
  mars: squeezed(30000, 5000), // past Deimos; the rovers' places and Phobos and Deimos stay true
  saturn: saturnSystemDistanceKm,
  pluto: plutoSystemDistanceKm,
  jupiter: squeezed(440000, 60000), // Io stays true
  uranus: squeezed(150000, 80000), // past Miranda
  neptune: squeezed(370000, 50000), // Triton stays true
};

/**
 * How far from a planet's centre a point at true distance r (km) is shown in
 * the viewable scale, in that planet's own system scale; null for a planet with
 * none (what is near it is shown at its true distance). It always grows with r.
 */
export const systemDistanceKm = (planetId, r) => SYSTEMS[planetId]?.(r) ?? null;

/** A planet as an anchor for mapNearPlanets, given where it is (heliocentric km): its system's own scale; null if it has none. */
function systemAnchor(planetId, posKm) {
  const shownKm = SYSTEMS[planetId];
  return shownKm ? { posKm, shownKm } : null;
}

/**
 * Where moons of one planet are shown at scale t, from where the planet
 * (`planetId`) truly is (heliocentric km): a function of a moon's offset from
 * it, giving heliocentric ecliptic km. In the planet's system scale if it has
 * one (see systemDistanceKm), otherwise at the true distance from the shown
 * planet (planets keep their true size in both scales).
 */
export function moonMapper(planetId, planetKm, t) {
  const anchor = systemAnchor(planetId, planetKm);
  if (anchor) {
    const map = nearPlanetsMapper(t, [anchor]);
    return (offsetKm) => map([planetKm[0] + offsetKm[0], planetKm[1] + offsetKm[1], planetKm[2] + offsetKm[2]]);
  }
  const shown = mapHeliocentric(planetKm, t);
  return (offsetKm) => [0, 1, 2].map((k) => shown[k] + offsetKm[k]);
}

/** Where one moon is shown at scale t (see moonMapper). */
export const mapMoon = (planetId, planetKm, offsetKm, t) => moonMapper(planetId, planetKm, t)(offsetKm);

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
 * An anchor may instead give `shownKm(r)`, its own distance from the centre
 * (as Saturn's system does: see saturnSystemDistanceKm).
 */
export const mapNearPlanets = (p, t, anchors) => nearPlanetsMapper(t, anchors)(p);

/**
 * mapNearPlanets for many points at one scale and one set of anchors: where the
 * planets themselves are shown is worked out once, not for every point.
 */
function nearPlanetsMapper(t, anchors) {
  if (t >= 1) return (p) => mapHeliocentric(p, t);
  const places = anchors.map((a) => {
    const planet0 = mapHeliocentric(a.posKm, 0);
    return { a, planet0, planet: t <= 0 ? planet0 : mapHeliocentric(a.posKm, t) };
  });
  return (p) => mapNear(p, t, places);
}

/** One point of nearPlanetsMapper, below true scale; `places` are the anchors with where each is shown. */
function mapNear(p, t, places) {
  const base = mapHeliocentric(p, t);
  const viewable = t <= 0 ? base : mapHeliocentric(p, 0);
  const shift = [0, 0, 0];
  let total = 0;
  for (const { a, planet0, planet } of places) {
    const rel = [p[0] - a.posKm[0], p[1] - a.posKm[1], p[2] - a.posKm[2]];
    const r = Math.hypot(rel[0], rel[1], rel[2]);
    if (r === 0 || r >= CLEAR_FADE_KM[1]) continue;
    const fade = 1 - smoothstep(Math.log(CLEAR_FADE_KM[0]), Math.log(CLEAR_FADE_KM[1]), Math.log(r));
    let clear;
    if (a.shownKm) clear = a.shownKm(r) * fade;
    else {
      const [lo, hi] = a.clearRadii;
      clear = a.radiusKm * (lo + ((hi - lo) * r) / (r + CLEAR_HALF_RADII * a.radiusKm)) * fade;
    }

    // In the viewable scale: where the plain mapping puts the point relative to the planet.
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

/** The Moon as shown at scale t, heliocentric ecliptic km: by Earth as shown, its true distance from it shrunk by moonOffsetFactor. */
export function mapMoonHeliocentric(earthKm, moonKm, t) {
  const earth = mapHeliocentric(earthKm, t);
  const f = moonOffsetFactor(t);
  return [0, 1, 2].map((k) => earth[k] + (moonKm[k] - earthKm[k]) * f);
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
    /** To a scale at once, without the animation (behind a cut, in a guided tour). */
    jump(value) {
      target = progress = value ? 1 : 0;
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
