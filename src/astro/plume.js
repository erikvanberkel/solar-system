// What the plumes of the different moons share: places on a moon, the flight of
// a grain thrown from one, and the arrays the renderer draws. Pure logic.
import { cross } from './vec3.js';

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
  const u = cross(axis, side);
  const l = Math.hypot(...u);
  const e1 = u.map((x) => x / l);
  const e2 = cross(axis, e1);
  return axis.map((x, k) => Math.cos(angle) * x + Math.sin(angle) * (Math.cos(turn) * e1[k] + Math.sin(turn) * e2[k]));
}

/** The longest flight drawn: after an hour the grains have thinned out of sight. */
export const MAX_FLIGHT_S = 3600;

/**
 * Seconds a grain thrown from `from` (km) at `velocity` (km/s) flies before it
 * falls back to the height it left, at most MAX_FLIGHT_S. `gm` is the moon's
 * gravity, km³/s².
 */
export function flightSeconds(from, velocity, gm) {
  // Plain numbers rather than arrays: this runs millions of times as the plumes are built.
  let [px, py, pz] = from;
  let [vx, vy, vz] = velocity;
  const start = Math.sqrt(px * px + py * py + pz * pz);
  const STEP = 10;
  for (let t = STEP; t <= MAX_FLIGHT_S; t += STEP) {
    let r = Math.sqrt(px * px + py * py + pz * pz);
    vx -= ((gm * px) / (r * r * r)) * (STEP / 2);
    vy -= ((gm * py) / (r * r * r)) * (STEP / 2);
    vz -= ((gm * pz) / (r * r * r)) * (STEP / 2);
    px += vx * STEP;
    py += vy * STEP;
    pz += vz * STEP;
    r = Math.sqrt(px * px + py * py + pz * pz);
    vx -= ((gm * px) / (r * r * r)) * (STEP / 2);
    vy -= ((gm * py) / (r * r * r)) * (STEP / 2);
    vz -= ((gm * pz) / (r * r * r)) * (STEP / 2);
    if (r < start) return t;
  }
  return MAX_FLIGHT_S;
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
