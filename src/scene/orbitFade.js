import { smoothstep } from '../scale.js';
import { BODY_BY_ID } from '../data/bodies.js';

/**
 * Opacity factor (0..1) for an orbit line. Planet orbits fade only when the
 * camera is close to the focused body compared with that body's distance from
 * the Sun (there they just streak across the sky as the edge-on ecliptic); a
 * moon's orbit stays while its planet is in focus; a body's own orbit fades as
 * the camera closes in on it.
 */
export function orbitOpacityFactor({ id, focusId, cameraDistanceKm, focusRadiusKm, focusHelioDistanceKm }) {
  let k = focusHelioDistanceKm > 0 ? smoothstep(0.05, 0.4, cameraDistanceKm / focusHelioDistanceKm) : 1;
  if (focusId !== 'sun' && BODY_BY_ID[id]?.parent === focusId) k = 1;
  if (id === focusId) k *= smoothstep(10, 60, cameraDistanceKm / focusRadiusKm);
  return k;
}
