// Planet positions from JPL's "Approximate Positions of the Planets" (E. M. Standish),
// Table 1 (valid 1800–2050), which also gives the dwarf planet Pluto; the Moon
// from the Astronomical Almanac's low-precision lunar formula, and other
// planets' moons from ./moons.js. All results: heliocentric ecliptic J2000, km.
import { centuriesSinceJ2000 } from './time.js';
import { MOONS, MOON_IDS, moonOffsetKm } from './moons.js';

export const AU_KM = 149597870.7;
export const PLANET_IDS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
// Pluto's orbit crosses Neptune's, so it is kept apart from the planets.
const DWARF_PLANET_IDS = ['pluto'];
/** Every body that circles the Sun itself. */
export const AROUND_SUN_IDS = [...PLANET_IDS, ...DWARF_PLANET_IDS];
const EARTH_MOON_MASS_RATIO = 81.30056;
const PLUTO_CHARON_MASS_RATIO = 8.196; // from their GM, 869.6 and 106.1 km³/s²
const DEG = Math.PI / 180;

// [J2000 value, rate per Julian century] for a (AU), e, I, L, long. perihelion, long. node (degrees).
// 'earth' holds the Earth–Moon barycenter elements, 'pluto' the Pluto–Charon one's.
export const ELEMENTS = {
  mercury: { a: [0.38709927, 0.00000037], e: [0.20563593, 0.00001906], i: [7.00497902, -0.00594749], L: [252.2503235, 149472.67411175], peri: [77.45779628, 0.16047689], node: [48.33076593, -0.12534081] },
  venus: { a: [0.72333566, 0.0000039], e: [0.00677672, -0.00004107], i: [3.39467605, -0.0007889], L: [181.9790995, 58517.81538729], peri: [131.60246718, 0.00268329], node: [76.67984255, -0.27769418] },
  earth: { a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], i: [-0.00001531, -0.01294668], L: [100.46457166, 35999.37244981], peri: [102.93768193, 0.32327364], node: [0, 0] },
  mars: { a: [1.52371034, 0.00001847], e: [0.0933941, 0.00007882], i: [1.84969142, -0.00813131], L: [-4.55343205, 19140.30268499], peri: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343] },
  jupiter: { a: [5.202887, -0.00011607], e: [0.04838624, -0.00013253], i: [1.30439695, -0.00183714], L: [34.39644051, 3034.74612775], peri: [14.72847983, 0.21252668], node: [100.47390909, 0.20469106] },
  saturn: { a: [9.53667594, -0.0012506], e: [0.05386179, -0.00050991], i: [2.48599187, 0.00193609], L: [49.95424423, 1222.49362201], peri: [92.59887831, -0.41897216], node: [113.66242448, -0.28867794] },
  uranus: { a: [19.18916464, -0.00196176], e: [0.04725744, -0.00004397], i: [0.77263783, -0.00242939], L: [313.23810451, 428.48202785], peri: [170.9542763, 0.40805281], node: [74.01692503, 0.04240589] },
  neptune: { a: [30.06992276, 0.00026291], e: [0.00859048, 0.00005105], i: [1.77004347, 0.00035372], L: [-55.12002969, 218.45945325], peri: [44.96476227, -0.32241464], node: [131.78422574, -0.00508664] },
  pluto: { a: [39.48211675, -0.00031596], e: [0.2488273, 0.0000517], i: [17.14001206, 0.00004818], L: [238.92903833, 145.20780515], peri: [224.06891629, -0.04062942], node: [110.30393684, -0.01183482] },
};

const wrapPi = (x) => {
  const t = (x + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
};

/** Solve Kepler's equation E − e·sin E = M (radians) by Newton's method. */
export function solveKepler(M, e) {
  M = wrapPi(M);
  let E = e > 0.8 ? Math.PI * Math.sign(M || 1) : M;
  for (let k = 0; k < 50; k++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

/** Osculating-style elements at jd: semi-major axis (km) and angles in radians. */
export function orbitalElements(id, jd) {
  const T = centuriesSinceJ2000(jd);
  const el = ELEMENTS[id];
  const v = (k) => el[k][0] + el[k][1] * T;
  const peri = v('peri') * DEG;
  const node = v('node') * DEG;
  return {
    aKm: v('a') * AU_KM,
    e: Math.min(0.99, Math.max(0, v('e'))),
    i: v('i') * DEG,
    node,
    argPeri: peri - node,
    M: wrapPi(v('L') * DEG - peri),
  };
}

/**
 * What every point of an orbit shares: its size and shape, and its two axes in
 * the ecliptic frame. Worked out once for a line of many points (see pointOnOrbit).
 */
export function orbitFrame(el) {
  const { aKm: a, e, i, node: O, argPeri: w } = el;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
  return {
    a,
    b: a * Math.sqrt(1 - e * e),
    e,
    x: [cw * cO - sw * sO * ci, cw * sO + sw * cO * ci, sw * si],
    y: [-sw * cO - cw * sO * ci, -sw * sO + cw * cO * ci, cw * si],
  };
}

/** Point at eccentric anomaly E on an orbit given by its orbitFrame, ecliptic km. */
export function pointOnOrbit({ a, b, e, x, y }, E) {
  const xp = a * (Math.cos(E) - e);
  const yp = b * Math.sin(E);
  return [x[0] * xp + y[0] * yp, x[1] * xp + y[1] * yp, x[2] * xp + y[2] * yp];
}

/** Point on the orbit at eccentric anomaly E, ecliptic km. */
export const positionOnOrbit = (el, E) => pointOnOrbit(orbitFrame(el), E);

export function planetHeliocentric(id, jd) {
  const el = orbitalElements(id, jd);
  return positionOnOrbit(el, solveKepler(el.M, el.e));
}

/** Geocentric Moon, ecliptic J2000 km (accuracy ~0.3°). */
export function moonGeocentric(jd) {
  const T = centuriesSinceJ2000(jd);
  const s = (a, b) => Math.sin((a + b * T) * DEG);
  const c = (a, b) => Math.cos((a + b * T) * DEG);
  const lon =
    218.32 + 481267.881 * T +
    6.29 * s(135.0, 477198.87) - 1.27 * s(259.3, -413335.36) + 0.66 * s(235.7, 890534.22) +
    0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03) -
    1.3969713 * T; // precession: ecliptic of date → J2000
  const lat = 5.13 * s(93.3, 483202.02) + 0.28 * s(228.2, 960400.89) - 0.28 * s(318.3, 6003.15) - 0.17 * s(217.6, -407332.21);
  const par =
    0.9508 + 0.0518 * c(135.0, 477198.87) + 0.0095 * c(259.3, -413335.36) + 0.0078 * c(235.7, 890534.22) + 0.0028 * c(269.9, 954397.74);
  const r = 6378.14 / Math.sin(par * DEG);
  const cl = Math.cos(lat * DEG);
  return [r * cl * Math.cos(lon * DEG), r * cl * Math.sin(lon * DEG), r * Math.sin(lat * DEG)];
}

/** A planet's place moved off the point it and its big moon circle; moonKm is the moon from the planet. */
function offBarycentre(planetKm, moonKm, massRatio) {
  const k = 1 / (1 + massRatio);
  return planetKm.map((x, i) => x - moonKm[i] * k);
}

/** Earth's heliocentric ecliptic J2000 position (km) at jd, as heliocentricPositions has it, without the other bodies. */
export function earthHeliocentric(jd) {
  return offBarycentre(planetHeliocentric('earth', jd), moonGeocentric(jd), EARTH_MOON_MASS_RATIO);
}

/**
 * Heliocentric ecliptic J2000 positions (km) of every body at jd, other planets'
 * moons included. Those moons are worked out when first read, and then kept: a
 * flight's path asks for every body at each of thousands of times, and reads
 * only the few it passes.
 */
export function heliocentricPositions(jd) {
  const out = { sun: [0, 0, 0] };
  for (const id of AROUND_SUN_IDS) out[id] = planetHeliocentric(id, jd);
  // Earth and Pluto each swing round the point they and their big moon circle.
  const geo = moonGeocentric(jd);
  out.earth = offBarycentre(out.earth, geo, EARTH_MOON_MASS_RATIO);
  out.moon = [out.earth[0] + geo[0], out.earth[1] + geo[1], out.earth[2] + geo[2]];
  const charon = moonOffsetKm('charon', jd);
  out.pluto = offBarycentre(out.pluto, charon, PLUTO_CHARON_MASS_RATIO);
  // Every moon has its key from the start, empty until read.
  for (const id of MOON_IDS) out[id] = undefined;
  return new Proxy(out, {
    get(target, key) {
      if (target[key] !== undefined || !Object.hasOwn(MOONS, key)) return target[key];
      const offset = key === 'charon' ? charon : moonOffsetKm(key, jd);
      const planet = target[MOONS[key].planet];
      return (target[key] = planet.map((x, k) => x + offset[k]));
    },
  });
}

const anomalySteps = new Map(); // per number of steps: see orbitAnomalySteps

/**
 * How far round from the planet each of the n + 1 points of an orbit line is,
 * as eccentric anomaly: from 0 to a full turn, densest at both ends. The same
 * for every orbit and every frame, so kept.
 */
export function orbitAnomalySteps(n) {
  let steps = anomalySteps.get(n);
  if (!steps) {
    steps = new Float64Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const x = k / n;
      steps[k] = 2 * Math.PI * (x - (0.9 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI));
    }
    steps[0] = 0;
    steps[n] = 2 * Math.PI;
    anomalySteps.set(n, steps);
  }
  return steps;
}

/**
 * Eccentric anomalies for drawing an orbit line that starts and ends exactly
 * at the planet (E0) and is sampled densely near it, so the line visibly
 * passes through the planet even at true scale.
 */
export const orbitAnomalies = (E0, n) => orbitAnomalySteps(n).map((step) => E0 + step);
