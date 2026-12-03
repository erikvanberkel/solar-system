// Mean moon orbits: an ellipse in a fixed reference plane whose tilt direction
// (node) and closest point (peri) turn steadily, the moon going round it at a
// steady rate plus, where one was found, a slow swing ahead and behind
// (wobble). Pure logic. Fitted to JPL Horizons by scripts/lib/orbit-fit.mjs.
//
// An orbit is { pole, aKm, e, iDeg, node, peri, lon, wobble }: `pole` is the
// reference plane's normal (ecliptic J2000 unit vector); `node` is the longitude
// of the ascending node Ω, `peri` the longitude of the closest point ϖ = Ω + ω
// and `lon` the mean longitude λ = ϖ + M, each [degrees at J2000, degrees per
// day]; `wobble` is [amplitude degrees, period days, phase degrees] or null.
import { solveKepler, positionOnOrbit } from './ephemeris.js';
import { equToEcl } from './frames.js';
import { J2000_JD } from './time.js';

const DEG = Math.PI / 180;
const CELESTIAL_NORTH = equToEcl([0, 0, 1]);

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Axes of a reference plane, ecliptic J2000: z along its pole, x toward where
 * it crosses Earth's equator going north (the vernal equinox for the ecliptic).
 */
export function orbitFrame(pole) {
  const z = pole;
  const k = cross(CELESTIAL_NORTH, z);
  const l = Math.hypot(...k);
  const x = l < 1e-9 ? [1, 0, 0] : k.map((c) => c / l);
  return { x, y: cross(z, x), z };
}

/** Node, closest point and mean longitude at jd, radians. */
export function orbitAnglesAt({ node, peri, lon, wobble }, jd) {
  const d = jd - J2000_JD;
  const swing = wobble ? wobble[0] * Math.sin((2 * Math.PI * d) / wobble[1] + wobble[2] * DEG) : 0;
  return {
    node: (node[0] + node[1] * d) * DEG,
    peri: (peri[0] + peri[1] * d) * DEG,
    lon: (lon[0] + lon[1] * d + swing) * DEG,
  };
}

// Each orbit's frame, worked out the first time it is needed and kept.
const FRAMES = new WeakMap();

/** A vector given in the reference plane's axes, turned into ecliptic J2000. */
function toEcliptic(orbit, [a, b, c]) {
  let frame = FRAMES.get(orbit);
  if (!frame) FRAMES.set(orbit, (frame = orbitFrame(orbit.pole)));
  const { x, y, z } = frame;
  return [0, 1, 2].map((k) => a * x[k] + b * y[k] + c * z[k]);
}

/** Position relative to the planet's centre at jd, km, ecliptic J2000. */
export function orbitOffsetKm(orbit, jd) {
  const { node, peri, lon } = orbitAnglesAt(orbit, jd);
  const el = { aKm: orbit.aKm, e: orbit.e, i: orbit.iDeg * DEG, node, argPeri: peri - node };
  return toEcliptic(orbit, positionOnOrbit(el, solveKepler(lon - peri, orbit.e)));
}

/** Unit normal of the orbit itself at jd, ecliptic J2000: seen from its tip, the moon goes round counter-clockwise. */
export function orbitNormal(orbit, jd) {
  const { node } = orbitAnglesAt(orbit, jd);
  const i = orbit.iDeg * DEG;
  return toEcliptic(orbit, [Math.sin(i) * Math.sin(node), -Math.sin(i) * Math.cos(node), Math.cos(i)]);
}

/** Days for one lap. */
export const orbitPeriodDays = (orbit) => 360 / Math.abs(orbit.lon[1]);
