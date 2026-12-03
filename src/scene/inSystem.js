import { BODY_BY_ID, CATALOG_BY_ID } from '../data/bodies.js';

// A spacecraft counts as in a moon's system within this many times the moon's distance from its planet.
export const IN_SYSTEM = 2;

const PLANETS_WITH_MOONS = new Set(Object.values(CATALOG_BY_ID).map((m) => m.planet));

/**
 * The planet whose system an id belongs to: a moon's (major or small) planet,
 * a planet that has moons itself, otherwise null (the Sun, Mercury, Venus,
 * anything that is not a body).
 */
export function systemOf(id) {
  const body = BODY_BY_ID[id];
  if (body && body.parent && body.parent !== 'sun') return body.parent;
  if (CATALOG_BY_ID[id]) return CATALOG_BY_ID[id].planet;
  return PLANETS_WITH_MOONS.has(id) && body ? id : null;
}

/**
 * Should this moon's name and orbit show? Yes while the focus is in its
 * system, or, when the focus is not a body at all (a spacecraft), while it is
 * near the planet.
 */
export function moonShows({ moonId, focusId, focusToPlanetKm, moonToPlanetKm }) {
  const planet = systemOf(moonId);
  if (systemOf(focusId) === planet) return true;
  if (BODY_BY_ID[focusId] || CATALOG_BY_ID[focusId]) return false;
  return focusToPlanetKm < IN_SYSTEM * moonToPlanetKm;
}
