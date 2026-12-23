// What the plumes of the different moons share: places on a moon, the flight of
// a grain thrown from one, and the arrays the renderer draws. Pure logic.
import { cross, dot, len, unit } from './vec3.js';

const DEG = Math.PI / 180;

/**
 * Unit vector in a body's own frame (+Y north pole, +X prime meridian, east
 * toward −Z, as three.js lays a map on a sphere).
 */
export function bodyDirection(latDeg, lonEastDeg) {
  const c = Math.cos(latDeg * DEG);
  return [c * Math.cos(lonEastDeg * DEG), Math.sin(latDeg * DEG), -c * Math.sin(lonEastDeg * DEG)];
}

/** A repeatable random number generator (mulberry32), 0 ≤ x < 1. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The unit vector `angle` radians away from the unit vector `axis`, turned
 * `turn` radians around it.
 */
export function tilted(axis, angle, turn) {
  const side = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const e1 = unit(cross(axis, side));
  const e2 = cross(axis, e1);
  return axis.map((x, k) => Math.cos(angle) * x + Math.sin(angle) * (Math.cos(turn) * e1[k] + Math.sin(turn) * e2[k]));
}

/** The longest flight drawn: after an hour the grains have thinned out of sight. */
export const MAX_FLIGHT_S = 3600;

/**
 * Seconds a grain thrown upward from `from` (km) at `velocity` (km/s) flies
 * before it falls back to the height it left, at most MAX_FLIGHT_S. `gm` is the
 * moon's gravity, km³/s². The flight is the far part of an ellipse round the
 * moon's centre: from the place it leaves, over the top, and as far down again.
 */
export function flightSeconds(from, velocity, gm) {
  const r = len(from);
  const energy = dot(velocity, velocity) / 2 - gm / r;
  if (energy >= 0) return MAX_FLIGHT_S; // faster than escape velocity
  const a = -gm / (2 * energy); // half the ellipse's long axis
  // The eccentricity times the sine and cosine of the eccentric anomaly where it leaves.
  const eSin = dot(from, velocity) / Math.sqrt(gm * a), eCos = 1 - r / a;
  const swept = 2 * (Math.PI - Math.atan2(eSin, eCos) + eSin); // of the mean anomaly
  return Math.min(MAX_FLIGHT_S, swept * Math.sqrt(a ** 3 / gm));
}

/**
 * Collects the grains of a plume. Per grain, `origin` (km) and `velocity` (km/s)
 * take three numbers each in the body frame, and `grain` three: where in its
 * flight it starts (0…1), its brightness, and its flight time (s).
 */
export function grainArrays(count, gm, random) {
  const origin = new Float32Array(3 * count);
  const velocity = new Float32Array(3 * count);
  const grain = new Float32Array(3 * count);
  let n = 0;
  return {
    add(from, v, brightness) {
      origin.set(from, 3 * n);
      velocity.set(v, 3 * n);
      grain.set([random(), brightness, flightSeconds(from, v, gm)], 3 * n);
      n++;
    },
    done: () => ({ count: n, origin: origin.subarray(0, 3 * n), velocity: velocity.subarray(0, 3 * n), grain: grain.subarray(0, 3 * n) }),
  };
}
