// The moons of other planets: where each is, and the light that falls on it.
// Pure logic. (Earth's Moon has its own formula in ephemeris.js.)
import { bodyOrientation, IAU } from './rotation.js';
import { planetHeliocentric } from './ephemeris.js';
import { J2000_JD } from './time.js';

const DEG = Math.PI / 180;

/**
 * Io and Enceladus each circle twice for every orbit of a partner moon, and that
 * resonance holds the closest point to the planet at twice the partner's
 * longitude less its own. `partnerW` is the partner's prime meridian (IAU:
 * degrees at J2000, degrees per day). Triton's orbit is a circle.
 */
export const MOONS = {
  io: { planet: 'jupiter', semiMajorKm: 421_800, eccentricity: 0.0041, partnerW: [36.022, 101.3747235] /* Europa */ },
  enceladus: { planet: 'saturn', semiMajorKm: 238_040, eccentricity: 0.0047, partnerW: [357.6, 131.5349316] /* Dione */ },
  triton: { planet: 'neptune', semiMajorKm: 354_759, eccentricity: 0 },
};
export const MOON_IDS = Object.keys(MOONS);

// Globes, for the shadows they cast: equatorial and polar radius, km.
export const PLANET_GLOBES = {
  jupiter: { equatorKm: 71492, poleKm: 66854 },
  saturn: { equatorKm: 60268, poleKm: 54364 },
  neptune: { equatorKm: 24764, poleKm: 24341 },
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Days for one turn, which for these locked moons is one orbit. */
export const periodDays = (id) => 360 / Math.abs(IAU[id].W[1]);

/**
 * Mean anomaly (radians): 0 at the closest point to the planet. Twice the
 * difference between the moon's longitude and its partner's; 0 for a circle.
 */
export function meanAnomaly(id, jd) {
  if (!MOONS[id].partnerW) return 0;
  const d = jd - J2000_JD;
  const [w0, rate] = IAU[id].W;
  const [p0, partnerRate] = MOONS[id].partnerW;
  const degrees = 2 * (w0 + rate * d - (p0 + partnerRate * d));
  return (((degrees % 360) + 360) % 360) * DEG;
}

/**
 * Position relative to the planet's centre, km, ecliptic J2000 (within about 1°).
 * The moon keeps one face to its planet, so on average the planet lies along its
 * prime meridian; the oval orbit swings it a little ahead and behind.
 */
export function moonOffsetKm(id, jd) {
  const { semiMajorKm, eccentricity } = MOONS[id];
  const { pole, meridian } = bodyOrientation(id, jd);
  const M = meanAnomaly(id, jd);
  const swing = 2 * eccentricity * Math.sin(M);
  const away = meridian.map((x) => -x);
  const ahead = cross(pole, away);
  const r = semiMajorKm * (1 - eccentricity * Math.cos(M));
  return away.map((x, k) => r * (Math.cos(swing) * x + Math.sin(swing) * ahead[k]));
}

const PENUMBRA_KM = 600;

/**
 * Share of sunlight reaching a point `offset` km from a planet's centre: 0 inside
 * the planet's shadow, 1 clear of it. `toSun` is a unit vector, `pole` the
 * planet's (the globe is flattened along it).
 */
export function planetShadowLight(offset, toSun, pole, { equatorKm, poleKm }) {
  // Stretch along the pole until the globe is a sphere.
  const k = equatorKm / poleKm - 1;
  const round = (v) => v.map((x, i) => x + k * dot(v, pole) * pole[i]);
  const p = round(offset);
  const s = round(toSun);
  const l = Math.hypot(...s);
  const along = dot(p, s) / l;
  if (along >= 0) return 1; // on the Sun's side of the planet
  const miss = Math.hypot(...p.map((x, i) => x - (along * s[i]) / l));
  return Math.min(1, Math.max(0, (miss - equatorKm) / PENUMBRA_KM + 0.5));
}

/**
 * The light on a moon at jd: `toSun` and `toPlanet` (unit vectors, ecliptic),
 * `sunlight` (0 in eclipse … 1) and `planetPhase`, the lit share of the planet
 * that its night side sees.
 */
export function moonLight(id, jd) {
  const { planet } = MOONS[id];
  const offset = moonOffsetKm(id, jd);
  const centre = planetHeliocentric(planet, jd);
  const r = Math.hypot(...centre);
  const toSun = centre.map((x) => -x / r);
  const d = Math.hypot(...offset);
  const toPlanet = offset.map((x) => -x / d);
  return {
    toSun,
    toPlanet,
    sunlight: planetShadowLight(offset, toSun, bodyOrientation(planet, jd).pole, PLANET_GLOBES[planet]),
    planetPhase: (1 - dot(toSun, toPlanet)) / 2,
  };
}
