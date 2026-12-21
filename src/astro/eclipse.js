// Shadows that one body casts on another: which bodies can, and how much of the
// Sun a body hides from a point. Pure logic; src/scene/eclipse.js does the same
// sum for every point drawn.
import { BODIES } from '../data/bodies.js';
import { smoothstep, SUN_RADIUS_KM } from '../scale.js';
import { cross, dot, len } from './vec3.js';

const meanRadiusKm = (b) => Math.cbrt(b.equatorialRadiusKm * (b.sideRadiusKm ?? b.equatorialRadiusKm) * b.polarRadiusKm);

/**
 * A body as the caster of a shadow: its globe, flattened along its pole unless
 * it is a moon, and the light its air bends into the middle of its shadow.
 */
function caster(body, isMoon) {
  const radiusKm = isMoon ? meanRadiusKm(body) : body.equatorialRadiusKm;
  return {
    id: body.id,
    isMoon,
    radiusKm,
    flattening: isMoon ? 0 : body.equatorialRadiusKm / body.polarRadiusKm - 1,
    lightRound: body.atmosphere?.shadowLight ?? [0, 0, 0],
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
    const along = flattening * dot(v, pole);
    return [v[0] + along * pole[0], v[1] + along * pole[1], v[2] + along * pole[2]];
  };
  const d = round(toCaster);
  const s = round(toSun);
  const dist = len(d);
  if (dot(d, s) <= 0 || dist === 0) return 0; // the globe is not on the Sun's side
  const size = radius / dist;
  const sep = len(cross(d, s)) / (dist * len(s));
  return Math.min(1, (size * size) / (sunSize * sunSize)) * (1 - smoothstep(Math.abs(size - sunSize), size + sunSize, sep));
}

/** Every globe that can stand between a spacecraft and the Sun: the planets and their major moons, as casters. */
export const GLOBES = BODIES.filter((b) => b.parent).map((b) => caster(b, b.parent !== 'sun'));

/**
 * The sunlight left at a point by the globes that may stand before the Sun:
 * red, green and blue, 1 being all of it. `toSunKm` is the Sun from the point;
 * each of `globes` is a caster with `toKm`, its centre from the point, and
 * `pole`, a unit vector, all along the same axes. Unlike sunCover this holds
 * for a point on a globe's own ground, where the globe is half the sky: there
 * the light goes as the Sun sets.
 */
export function sunlightPast(toSunKm, globes) {
  const sunKm = len(toSunKm);
  const sunSize = Math.asin(Math.min(1, SUN_RADIUS_KM / sunKm));
  const light = [1, 1, 1];
  for (const g of globes) {
    // Stretched along the pole until the globe is a sphere, as in sunCover.
    const round = (v) => {
      const along = g.flattening * dot(v, g.pole);
      return [v[0] + along * g.pole[0], v[1] + along * g.pole[1], v[2] + along * g.pole[2]];
    };
    const d = round(g.toKm);
    const s = round(toSunKm);
    const dist = len(d);
    if (dist === 0) continue;
    const size = Math.asin(Math.min(1, g.radiusKm / dist));
    const sep = Math.atan2(len(cross(d, s)), dot(d, s));
    if (sep >= size + sunSize) continue;
    const cover = Math.min(1, (size * size) / (sunSize * sunSize)) * (1 - smoothstep(Math.abs(size - sunSize), size + sunSize, sep));
    for (let k = 0; k < 3; k++) light[k] *= 1 - cover + cover * g.lightRound[k];
  }
  return light;
}
