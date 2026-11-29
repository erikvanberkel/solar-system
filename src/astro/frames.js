// Coordinate frames.
// Ecliptic J2000: x toward the vernal equinox, z toward ecliptic north.
// Scene (three.js, Y up): [x, z, -y] of the ecliptic frame.

export const OBLIQUITY_J2000_RAD = (23.4392911 * Math.PI) / 180;
const COS_E = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_E = Math.sin(OBLIQUITY_J2000_RAD);

/** Equatorial (ICRF) vector → ecliptic J2000 vector. */
export function equToEcl([x, y, z]) {
  return [x, y * COS_E + z * SIN_E, -y * SIN_E + z * COS_E];
}

/** Ecliptic J2000 vector → scene-frame vector. */
export function eclToScene([x, y, z]) {
  return [x, z, -y];
}

/**
 * Turn about the scene's x axis that carries a sky map drawn in equatorial
 * coordinates (celestial north up the y axis) into the scene's ecliptic frame.
 */
export const SKY_TILT_X_RAD = -OBLIQUITY_J2000_RAD;
