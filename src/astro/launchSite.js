// Launch Complex 41 at Cape Canaveral, where both Voyagers left from: where it
// is, and the pictures of the ground round it (scripts/fetch-launch-ground.mjs).
import { bodyOrientation, sceneBasis } from './rotation.js';
import { surfacePointKm } from './earthFixed.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { cross, dot, len, sub, unit } from './vec3.js';

export const LAUNCH_SITE = { lat: 28.5834, lon: -80.583 };

/** Bounds in degrees round the site. */
const round = (lat, lon) => ({
  west: LAUNCH_SITE.lon - lon, east: LAUNCH_SITE.lon + lon, south: LAUNCH_SITE.lat - lat, north: LAUNCH_SITE.lat + lat,
});
/** The pictures of the ground, from wide to close: each covers `bounds` evenly in latitude and longitude, `size` pixels a side. */
export const LAUNCH_GROUND = {
  region: { path: 'launch/region.jpg', size: 4096, bounds: round(10, 10) },
  cape: { path: 'launch/cape.jpg', size: 2048, bounds: round(0.14, 0.16) },
  pad: { path: 'launch/pad.jpg', size: 2048, bounds: round(0.011, 0.0125) },
};

const DEG = Math.PI / 180;
const add = (a, b, k) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const { equatorialRadiusKm: RE, polarRadiusKm: RP } = BODY_BY_ID.earth;

/** Earth's axes in the frame of the site: x east, y up, z south, as they always are there. */
const FIXED = { meridian: [1, 0, 0], east: [0, 1, 0], pole: [0, 0, 1] };

/** East, up and south at the site, given Earth's axes (as from earthFixedBasis); up is square to the ground as drawn. */
function axesAt({ meridian, east, pole }) {
  const phi = LAUNCH_SITE.lat * DEG, lam = LAUNCH_SITE.lon * DEG;
  const out = [0, 1, 2].map((k) => Math.cos(lam) * meridian[k] + Math.sin(lam) * east[k]);
  const up = unit([0, 1, 2].map((k) => (Math.cos(phi) / RE) * out[k] + (Math.sin(phi) / RP) * pole[k]));
  const eastward = unit(cross(pole, up));
  return { x: eastward, y: up, z: cross(eastward, up) };
}

const siteFixed = surfacePointKm(LAUNCH_SITE.lat, LAUNCH_SITE.lon, FIXED);
const axesFixed = axesAt(FIXED);

/** A place on Earth's ground (or `liftKm` above it) as seen from the site: km east, up and south of it. */
export function fromSiteKm(lat, lon, liftKm = 0) {
  const d = sub(surfacePointKm(lat, lon, FIXED, liftKm), siteFixed);
  return [dot(d, axesFixed.x), dot(d, axesFixed.y), dot(d, axesFixed.z)];
}

/** The site at jd in the scene's axes: `offsetKm` from Earth's centre, and the unit vectors `x` (east), `y` (up) and `z` (south). */
export function siteFrame(jd) {
  const b = sceneBasis(bodyOrientation('earth', jd));
  const basis = { meridian: b.x, east: b.z.map((c) => -c), pole: b.y };
  return { offsetKm: surfacePointKm(LAUNCH_SITE.lat, LAUNCH_SITE.lon, basis), ...axesAt(basis) };
}

/** A place in metres east, up and south of the site, as km from it in the scene's axes. */
export const siteToScene = (frame, [east, high, south]) => (
  [0, 1, 2].map((k) => (east * frame.x[k] + high * frame.y[k] + south * frame.z[k]) / 1000)
);

const EARTH_KM = 6371;
const CLEAR_KM = 0.003;

/** How high over the ground a place is, given as km from the site in the scene's axes. */
export const heightKm = (frame, at) => len(add(at, frame.y, EARTH_KM)) - EARTH_KM;

/** A place for the camera (km from the site, scene axes), lifted clear of the ground if it is not. */
export function clearOfGround(frame, at) {
  const high = heightKm(frame, at);
  if (high >= CLEAR_KM) return at;
  const lift = (EARTH_KM + CLEAR_KM) / (EARTH_KM + high);
  return add(add(at, frame.y, EARTH_KM).map((c) => c * lift), frame.y, -EARTH_KM);
}
