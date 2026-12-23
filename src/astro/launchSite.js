// Places on Earth that a guided tour shows from close by: where they are, and the
// pictures of the ground round them (scripts/fetch-launch-ground.mjs).
import { bodyToScene } from './rotation.js';
import { earthFixedBasis, surfacePointKm } from './earthFixed.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { add, cross, dot, len, scaled, sub, unit } from './vec3.js';

const DEG = Math.PI / 180;
const { equatorialRadiusKm: RE, polarRadiusKm: RP, radiusKm: EARTH_KM } = BODY_BY_ID.earth;

/** Earth's own axes, as earthFixedBasis gives them. */
const FIXED = { meridian: [1, 0, 0], east: [0, 1, 0], pole: [0, 0, 1] };

/**
 * A place on Earth: its `ground` is the pictures of the ground round it, from
 * wide to close, each { path, size, bounds }: it covers `bounds` evenly in
 * latitude and longitude, `size` pixels a side.
 */
function createSite({ lat, lon, ground }) {
  const phi = lat * DEG, lam = lon * DEG;
  /** East, up and south at the site, given Earth's axes (as from earthFixedBasis); up is square to the ground as drawn. */
  function axesAt({ meridian, east, pole }) {
    const out = [0, 1, 2].map((k) => Math.cos(lam) * meridian[k] + Math.sin(lam) * east[k]);
    const up = unit([0, 1, 2].map((k) => (Math.cos(phi) / RE) * out[k] + (Math.sin(phi) / RP) * pole[k]));
    const eastward = unit(cross(pole, up));
    return { x: eastward, y: up, z: cross(eastward, up) };
  }
  const siteFixed = surfacePointKm(lat, lon, FIXED);
  const axesFixed = axesAt(FIXED);
  return {
    lat, lon, ground,
    /** A place on Earth's ground (or `liftKm` above it) as seen from the site: km east, up and south of it. */
    fromSiteKm(toLat, toLon, liftKm = 0) {
      const d = sub(surfacePointKm(toLat, toLon, FIXED, liftKm), siteFixed);
      return [dot(d, axesFixed.x), dot(d, axesFixed.y), dot(d, axesFixed.z)];
    },
    /** The site at jd in the scene's axes: `offsetKm` from Earth's centre, and the unit vectors `x` (east), `y` (up) and `z` (south). */
    frame(jd) {
      const basis = earthFixedBasis(jd);
      return { offsetKm: surfacePointKm(lat, lon, basis), ...axesAt(basis) };
    },
  };
}

/** Bounds in degrees round a place. */
const round = ({ lat, lon }, dLat, dLon) => ({ west: lon - dLon, east: lon + dLon, south: lat - dLat, north: lat + dLat });

/** Launch Complex 41 at Cape Canaveral, where both Voyagers left from. */
const AT_41 = { lat: 28.5834, lon: -80.583 };
export const PAD_41 = createSite({
  ...AT_41,
  ground: {
    region: { path: 'launch/region.jpg', size: 4096, bounds: round(AT_41, 10, 10) },
    around: { path: 'launch/cape.jpg', size: 2048, bounds: round(AT_41, 0.14, 0.16) },
    near: { path: 'launch/pad.jpg', size: 2048, bounds: round(AT_41, 0.011, 0.0125) },
  },
});

/** Launch Complex 39B, five km up the coast, where STS-31 left from: it shares the wider pictures. */
const AT_39B = { lat: 28.62716, lon: -80.62085 };
export const PAD_39B = createSite({
  ...AT_39B,
  ground: { ...PAD_41.ground, near: { path: 'launch/pad39b.jpg', size: 2048, bounds: round(AT_39B, 0.011, 0.0125) } },
});

/** Where STS-31's wheels touched runway 22 at Edwards Air Force Base, in the desert of California. */
const AT_EDWARDS = { lat: 34.913, lon: -117.867 };
export const EDWARDS = createSite({
  ...AT_EDWARDS,
  ground: {
    region: { path: 'launch/california.jpg', size: 4096, bounds: round(AT_EDWARDS, 7.5, 7.5) },
    around: { path: 'launch/antelope-valley.jpg', size: 2048, bounds: round(AT_EDWARDS, 0.38, 0.46) },
    near: { path: 'launch/edwards.jpg', size: 1024, bounds: round(AT_EDWARDS, 0.05, 0.06) },
  },
});

/** A place in metres east, up and south of the site, as km from it in the scene's axes. */
export const siteToScene = (frame, place) => bodyToScene(place, frame).map((m) => m / 1000);

const CLEAR_KM = 0.003;

/** How high over the ground a place is, given as km from the site in the scene's axes. */
export const heightKm = (frame, at) => len(add(at, frame.y, EARTH_KM)) - EARTH_KM;

/** A place for the camera (km from the site, scene axes), lifted clear of the ground if it is not. */
export function clearOfGround(frame, at) {
  const high = heightKm(frame, at);
  if (high >= CLEAR_KM) return at;
  const lift = (EARTH_KM + CLEAR_KM) / (EARTH_KM + high);
  return add(scaled(add(at, frame.y, EARTH_KM), lift), frame.y, -EARTH_KM);
}
