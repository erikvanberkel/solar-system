// Shadows that one body casts on another: which bodies can, and how much of the
// Sun a body hides from a point. Pure logic; src/scene/eclipse.js does the same
// sum for every point drawn.
import { BODIES } from '../data/bodies.js';

// Light that still reaches the middle of a shadow, as a share of full sunlight
// in red, green and blue: Earth's air bends red light into its shadow, which is
// what colours the Moon in a total eclipse (far brighter here than in life).
const LIGHT_ROUND = { earth: [0.1, 0.024, 0.008] };

const meanRadiusKm = (b) => Math.cbrt(b.equatorialRadiusKm * (b.sideRadiusKm ?? b.equatorialRadiusKm) * b.polarRadiusKm);

/** A body as the caster of a shadow: its globe, flattened along its pole unless it is a moon. */
function caster(body, isMoon) {
  const radiusKm = isMoon ? meanRadiusKm(body) : body.equatorialRadiusKm;
  return {
    id: body.id,
    radiusKm,
    flattening: isMoon ? 0 : body.equatorialRadiusKm / body.polarRadiusKm - 1,
    lightRound: LIGHT_ROUND[body.id] ?? [0, 0, 0],
  };
}

/**
 * For each body, the bodies whose shadows can fall on it: on a planet its
 * major moons, on a moon its planet. (A moon's shadow on another moon is left
 * out.) Bodies nothing can shadow have no entry.
 */
export const SHADOW_CASTERS = Object.fromEntries(
  BODIES.filter((b) => b.parent).map((b) => {
    const moons = BODIES.filter((m) => m.parent === b.id).map((m) => caster(m, true));
    const planet = b.parent !== 'sun' ? [caster(BODIES.find((p) => p.id === b.parent), false)] : [];
    return [b.id, [...moons, ...planet]];
  }).filter(([, casters]) => casters.length > 0),
);

/**
 * Share of the Sun's disc (0 … 1) hidden from a point by a globe. `toCaster` is
 * the globe's centre from the point, in the unit of `radius` (its equatorial
 * radius); `toSun` a unit vector; `sunSize` the Sun's angular radius, radians.
 * `pole` and `flattening` (equatorial over polar radius, less 1) describe a
 * flattened globe. A globe smaller in the sky than the Sun hides at most its
 * own share of the disc.
 */
export function sunCover(toCaster, radius, toSun, sunSize, pole = [0, 0, 1], flattening = 0) {
  // Stretch along the pole until the globe is a sphere.
  const round = (v) => {
    const along = flattening * (v[0] * pole[0] + v[1] * pole[1] + v[2] * pole[2]);
    return [v[0] + along * pole[0], v[1] + along * pole[1], v[2] + along * pole[2]];
  };
  const d = round(toCaster);
  const s = round(toSun);
  const sl = Math.hypot(s[0], s[1], s[2]);
  const dist = Math.hypot(d[0], d[1], d[2]);
  if ((d[0] * s[0] + d[1] * s[1] + d[2] * s[2]) <= 0 || dist === 0) return 0; // the globe is not on the Sun's side
  const size = radius / dist;
  const sep = Math.hypot(d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]) / (dist * sl);
  const lo = Math.abs(size - sunSize);
  const hi = size + sunSize;
  const u = Math.min(1, Math.max(0, (sep - lo) / (hi - lo)));
  return Math.min(1, (size * size) / (sunSize * sunSize)) * (1 - u * u * (3 - 2 * u));
}
