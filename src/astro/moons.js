// The moons of other planets: where each is, and the light that falls on it.
// Pure logic. (Earth's Moon has its own formula in ephemeris.js.)
import { bodyOrientation, IAU } from './rotation.js';
import { planetHeliocentric } from './ephemeris.js';
import { orbitOffsetKm, orbitNormal, orbitPeriodDays } from './moonOrbits.js';
import { J2000_JD } from './time.js';
import { MOON_CATALOG } from '../data/moonCatalog.js';

const DEG = Math.PI / 180;
const CATALOG = Object.fromEntries(MOON_CATALOG.map((m) => [m.id, m]));

// Major moons that follow their mean orbit from the catalogue (see moonOrbits.js).
const FROM_CATALOG = [
  'phobos', 'deimos', 'europa', 'ganymede', 'callisto', 'mimas', 'tethys', 'dione',
  'rhea', 'iapetus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon',
];

/**
 * Io and Enceladus each circle twice for every orbit of a partner moon, and that
 * resonance holds the closest point to the planet at twice the partner's
 * longitude less its own. `partnerW` is the partner's prime meridian (IAU:
 * degrees at J2000, degrees per day). Triton's and Charon's orbits are circles.
 *
 * Titan's orbit (`fit`) is instead fitted to JPL Horizons (SAT441) over
 * 2004–2017, the Cassini years, to within 1,000 km: a precessing ellipse in a
 * fixed plane, its pole an ecliptic J2000 unit vector, longitudes measured in
 * that plane from its ascending node on the ecliptic, at J2000.
 *
 * The other major moons follow their `orbit` from the catalogue.
 */
export const MOONS = {
  io: { planet: 'jupiter', semiMajorKm: 421_800, eccentricity: 0.0041, partnerW: [36.022, 101.3747235] /* Europa */ },
  enceladus: { planet: 'saturn', semiMajorKm: 238_040, eccentricity: 0.0047, partnerW: [357.6, 131.5349316] /* Dione */ },
  titan: {
    planet: 'saturn', semiMajorKm: 1_221_865, eccentricity: 0.02871,
    fit: {
      pole: [0.087642, 0.456745, 0.88527],
      meanLongitudeDeg: 327.9521, degPerDay: 22.57697153,
      periapsisLongitudeDeg: 164.253, periapsisDegPerDay: 0.0014554,
    },
  },
  triton: { planet: 'neptune', semiMajorKm: 354_759, eccentricity: 0 },
  charon: { planet: 'pluto', semiMajorKm: 19_596, eccentricity: 0 },
  ...Object.fromEntries(
    FROM_CATALOG.map((id) => {
      const { planet, orbit } = CATALOG[id];
      return [id, { planet, semiMajorKm: orbit.aKm, eccentricity: orbit.e, orbit }];
    }),
  ),
};
export const MOON_IDS = Object.keys(MOONS);

// Globes, for the shadows they cast: equatorial and polar radius, km.
export const PLANET_GLOBES = {
  mars: { equatorKm: 3396.2, poleKm: 3376.2 },
  jupiter: { equatorKm: 71492, poleKm: 66854 },
  saturn: { equatorKm: 60268, poleKm: 54364 },
  uranus: { equatorKm: 25559, poleKm: 24973 },
  neptune: { equatorKm: 24764, poleKm: 24341 },
  pluto: { equatorKm: 1188.3, poleKm: 1188.3 },
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The catalogue orbit a moon follows: a major moon's from MOONS, a small moon's own; none for Io, Enceladus, Titan, Triton and Charon, which move as above. */
const orbitOf = (id) => (MOONS[id] ? MOONS[id].orbit : CATALOG[id]?.orbit);

/** Days for one lap, which for the locked moons is also one turn. */
export function periodDays(id) {
  const orbit = orbitOf(id);
  return orbit ? orbitPeriodDays(orbit) : 360 / Math.abs(IAU[id].W[1]);
}

/**
 * Pole and prime meridian (unit vectors, ecliptic J2000) of a moon that keeps
 * one face to its planet: the pole along its orbit's normal, the prime meridian
 * toward the planet.
 */
export function lockedOrientation(id, jd) {
  const pole = orbitNormal(orbitOf(id), jd);
  const toPlanet = moonOffsetKm(id, jd).map((x) => -x);
  const along = dot(toPlanet, pole);
  const square = toPlanet.map((x, k) => x - along * pole[k]);
  const l = Math.hypot(...square);
  return { pole, meridian: square.map((x) => x / l) };
}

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

/** A fitted orbit's position relative to the planet's centre, km, ecliptic J2000. */
function fittedOffsetKm({ semiMajorKm: a, eccentricity: e, fit }, jd) {
  const d = jd - J2000_JD;
  const peri = (fit.periapsisLongitudeDeg + fit.periapsisDegPerDay * d) * DEG;
  const M = (fit.meanLongitudeDeg + fit.degPerDay * d) * DEG - peri;
  let E = M;
  for (let k = 0; k < 4; k++) E = M + e * Math.sin(E); // converges at once for orbits this round
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const c = Math.cos(peri), s = Math.sin(peri);
  const u = xp * c - yp * s, v = xp * s + yp * c;
  // In-plane axes: x at the ascending node on the ecliptic, y a quarter turn on.
  const z = fit.pole;
  const l = Math.hypot(z[0], z[1]);
  const x = [-z[1] / l, z[0] / l, 0];
  const y = cross(z, x);
  return [0, 1, 2].map((k) => u * x[k] + v * y[k]);
}

/**
 * Position relative to the planet's centre, km, ecliptic J2000 (within about 1°).
 * The moon keeps one face to its planet, so on average the planet lies along its
 * prime meridian; the oval orbit swings it a little ahead and behind. A fitted
 * orbit (Titan's) is followed instead, and so is a catalogue orbit (the other
 * major moons, and any small moon by its catalogue id).
 */
export function moonOffsetKm(id, jd) {
  const orbit = orbitOf(id);
  if (orbit) return orbitOffsetKm(orbit, jd);
  if (MOONS[id].fit) return fittedOffsetKm(MOONS[id], jd);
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
