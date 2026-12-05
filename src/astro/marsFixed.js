// Places on Mars, in Mars's own spin frame (km): +X toward latitude 0 / longitude 0,
// +Y the north pole, and 90°E on −Z, just as the drawn globe's texture lies. The
// rotation comes from the same IAU model that turns the globe, so a point lands
// exactly on its spot of the map.
import { bodyOrientation } from './rotation.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { cross, len } from './vec3.js';

const DEG = Math.PI / 180;
export const MARS = { equatorialKm: BODY_BY_ID.mars.equatorialRadiusKm, polarKm: BODY_BY_ID.mars.polarRadiusKm };

/** A point on the flattened Mars (as the globe is drawn), heightKm above it along its radial, in the body frame. */
export function bodyPointKm(latDeg, lonDeg, heightKm = 0) {
  const phi = latDeg * DEG, lam = lonDeg * DEG;
  const p = [
    MARS.equatorialKm * Math.cos(phi) * Math.cos(lam),
    MARS.polarKm * Math.sin(phi),
    -MARS.equatorialKm * Math.cos(phi) * Math.sin(lam),
  ];
  const r = len(p);
  return p.map((x) => x * (1 + heightKm / r));
}

/** Unit vectors up (the radial of the drawn point), east and north at a place, in the body frame. */
export function localFrame(latDeg, lonDeg) {
  const lam = lonDeg * DEG;
  const p = bodyPointKm(latDeg, lonDeg);
  const r = len(p);
  const up = p.map((x) => x / r);
  const east = [-Math.sin(lam), 0, -Math.cos(lam)];
  return { up, east, north: cross(up, east) };
}

/**
 * The hole to cut in the drawn globe around a place: the unit direction of its
 * centre in the sphere geometry's own (unscaled) coordinates, and the cosine of
 * the hole's angular radius.
 */
export function capFor(latDeg, lonDeg, radiusKm) {
  const phi = latDeg * DEG, lam = lonDeg * DEG;
  return {
    dir: [Math.cos(phi) * Math.cos(lam), Math.sin(phi), -Math.cos(phi) * Math.sin(lam)],
    cosAngle: Math.cos(radiusKm / MARS.equatorialKm),
  };
}

/** A body-frame vector (km) in ecliptic J2000 coordinates at jd. */
export function bodyToEcliptic(v, jd) {
  const { pole, meridian } = bodyOrientation('mars', jd);
  const third = cross(meridian, pole);
  return [0, 1, 2].map((k) => v[0] * meridian[k] + v[1] * pole[k] + v[2] * third[k]);
}

/** A body-frame vector (km) in scene coordinates, given the basis of Mars's spin group (as from sceneBasis). */
export const bodyToScene = (v, basis) => [0, 1, 2].map((k) => v[0] * basis.x[k] + v[1] * basis.y[k] + v[2] * basis.z[k]);
