// Earth satellites in bulk: reads two-line element sets and moves thousands of
// satellites cheaply enough to do it every frame. Orbits are treated as circles
// whose plane and phase drift at the secular J2 rates (Earth's oblateness),
// which stays within tens of km of the full SGP4 model near the snapshot date.
import { equToEcl, eclToScene } from './frames.js';
import { J2000_JD } from './time.js';

export const EARTH_MU = 398600.4418; // km³/s²
export const EARTH_RADIUS_KM = 6378.137;
const J2 = 1.08262668e-3;
const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;

/** Starlink's orbital shells, told apart by inclination. */
export const SHELLS = [
  { label: '43°', maxIncDeg: 48 },
  { label: '53°', maxIncDeg: 60 },
  { label: '70°', maxIncDeg: 80 },
  { label: '97°', maxIncDeg: 180 },
];

export function shellIndex(incDeg) {
  return SHELLS.findIndex((s) => incDeg < s.maxIncDeg);
}

const mod360 = (x) => ((x % 360) + 360) % 360;

/** Orbit radius (km) and drift rates (degrees per day) of a circular orbit. */
export function orbit(incDeg, revPerDay) {
  const n = (revPerDay * TWO_PI) / 86400; // rad/s
  const a = Math.cbrt(EARTH_MU / (n * n));
  const k = 1.5 * J2 * (EARTH_RADIUS_KM / a) ** 2 * revPerDay * 360;
  const cosI = Math.cos(incDeg * DEG);
  return {
    a,
    raanRate: -k * cosI,
    // Mean motion plus the turning of the perigee; TLE mean motion already holds the J2 part of Ṁ.
    argLatRate: revPerDay * 360 + k * (2.5 * cosI * cosI - 0.5),
  };
}

function epochToJd(field) {
  const yy = Number(field.slice(0, 2));
  const year = yy < 57 ? 2000 + yy : 1900 + yy;
  return Date.UTC(year, 0, 1) / 86400000 + 2440587.5 + Number(field.slice(2)) - 1;
}

/**
 * Parses three-line element sets (name, line 1, line 2). Eccentricity is
 * dropped: argument of perigee and mean anomaly merge into one angle along
 * the orbit, the argument of latitude.
 */
export function parseTle(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const sats = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const l1 = lines[i], l2 = lines[i + 1];
    if (!l1.startsWith('1 ') || !l2.startsWith('2 ') || l2.length < 63) continue;
    const sat = {
      name: i > 0 ? lines[i - 1].trim() : '',
      epochJd: epochToJd(l1.slice(18, 32)),
      incDeg: Number(l2.slice(8, 16)),
      raanDeg: Number(l2.slice(17, 25)),
      argLatDeg: mod360(Number(l2.slice(34, 42)) + Number(l2.slice(43, 51))),
      revPerDay: Number(l2.slice(52, 63)),
      // How fast drag speeds it up, revolutions per day² (the TLE holds half of it).
      revPerDay2: 2 * Number(l1.slice(33, 43)),
    };
    if (Object.values(sat).every((v) => typeof v === 'string' || Number.isFinite(v)) && sat.revPerDay > 0) sats.push(sat);
    i++;
  }
  return sats;
}

/**
 * Brings every satellite to one common epoch and packs the constellation as
 * [inclination°, node°, argument of latitude°, revolutions/day] per satellite.
 */
export function buildSnapshot(sats, epochJd) {
  const elements = [];
  const round = (x, digits) => Number(x.toFixed(digits));
  for (const s of sats) {
    const { raanRate, argLatRate } = orbit(s.incDeg, s.revPerDay);
    const dt = epochJd - s.epochJd;
    elements.push(
      round(s.incDeg, 4),
      round(mod360(s.raanDeg + raanRate * dt), 4),
      round(mod360(s.argLatDeg + argLatRate * dt), 4),
      round(s.revPerDay, 8),
    );
  }
  return { epochJd, count: sats.length, elements };
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

const PLANE_NORMAL_DEG = 0.75; // a plane holds the orbits this close to its seed orbit,
const PLANE_HEIGHT_KM = 10; // ...at this height of it: any two members are within 1.5° and 20 km
const PLANE_NODE_WINDOW = 3 * DEG; // nodes farther apart than this cannot be that close

/**
 * Groups satellites into orbit planes as they were at the snapshot epoch: same
 * shell, orbit normals within 0.75° and heights within 10 km of the plane's seed.
 * Seeds are taken most crowded first, so real planes form around their own
 * satellites, and satellites being raised or lowered between two planes cannot
 * chain them together. Satellites in one plane drift at one rate, so the
 * grouping holds for weeks.
 */
function assignPlanes({ count, shell, a, cosI, sinI, raan0 }) {
  const cosTol = Math.cos(PLANE_NORMAL_DEG * DEG);
  const node = Float64Array.from({ length: count }, (_, i) => ((raan0[i] % TWO_PI) + TWO_PI) % TWO_PI);
  const order = Array.from({ length: count }, (_, i) => i).sort((x, y) => node[x] - node[y]);
  const at = new Int32Array(count);
  order.forEach((i, k) => {
    at[i] = k;
  });
  /** Calls visit(j) for every satellite that shares i's plane (nearby in node order, both ways round). */
  const samePlane = (i, visit) => {
    for (const dir of [1, -1]) {
      for (let s = 1; s < count; s++) {
        const j = order[(((at[i] + dir * s) % count) + count) % count];
        let gap = dir * (node[j] - node[i]);
        if (gap < 0) gap += TWO_PI;
        if (gap > PLANE_NODE_WINDOW) break;
        if (shell[i] !== shell[j] || Math.abs(a[i] - a[j]) > PLANE_HEIGHT_KM) continue;
        // Angle between the two orbit normals.
        if (cosI[i] * cosI[j] + sinI[i] * sinI[j] * Math.cos(raan0[i] - raan0[j]) >= cosTol) visit(j);
      }
    }
  };
  const crowd = new Int32Array(count);
  for (let i = 0; i < count; i++) samePlane(i, () => crowd[i]++);
  const seeds = Array.from({ length: count }, (_, i) => i).sort((x, y) => crowd[y] - crowd[x] || node[x] - node[y]);
  const plane = new Int32Array(count).fill(-1);
  for (const i of seeds) {
    if (plane[i] >= 0) continue;
    plane[i] = i;
    samePlane(i, (j) => {
      if (plane[j] < 0) plane[j] = i;
    });
  }
  return plane;
}

/** A constellation ready to be moved: precomputes each orbit's constants. */
export function createConstellation({ epochJd, count, elements }) {
  const a = new Float64Array(count);
  const cosI = new Float64Array(count), sinI = new Float64Array(count);
  const raan0 = new Float64Array(count), raanRate = new Float64Array(count);
  const u0 = new Float64Array(count), uRate = new Float64Array(count);
  const shell = new Uint8Array(count);
  const shellCounts = SHELLS.map(() => 0);
  const periods = [];
  for (let i = 0; i < count; i++) {
    const [incDeg, raanDeg, argLatDeg, revPerDay] = elements.slice(4 * i, 4 * i + 4);
    const o = orbit(incDeg, revPerDay);
    a[i] = o.a;
    cosI[i] = Math.cos(incDeg * DEG);
    sinI[i] = Math.sin(incDeg * DEG);
    raan0[i] = raanDeg * DEG;
    raanRate[i] = o.raanRate * DEG;
    u0[i] = argLatDeg * DEG;
    uRate[i] = o.argLatRate * DEG;
    shell[i] = shellIndex(incDeg);
    shellCounts[shell[i]]++;
    periods.push(1440 / revPerDay);
  }
  const radii = [...a].sort((x, y) => x - y);
  periods.sort((x, y) => x - y);
  const planeId = assignPlanes({ count, shell, a, cosI, sinI, raan0 });

  return {
    count,
    epochJd,
    /** Shell index (into SHELLS) of every satellite. */
    shell,
    shellCounts,
    /** Orbit radius of every satellite, km. */
    radiusKm: a,
    /** Satellites sharing an orbit plane (and height) share an id. */
    planeId,
    /** Unit orbit normals (equator-of-date frame) as x, y, z triples. */
    normalsAt(jd) {
      const out = new Float64Array(3 * count);
      const dt = jd - epochJd;
      for (let i = 0; i < count; i++) {
        const node = raan0[i] + raanRate[i] * dt;
        out[3 * i] = sinI[i] * Math.sin(node);
        out[3 * i + 1] = -sinI[i] * Math.cos(node);
        out[3 * i + 2] = cosI[i];
      }
      return out;
    },
    /** Argument of latitude (radians, 0 to 2π): how far along its orbit from the ascending node. */
    argLatAt(jd) {
      const out = new Float64Array(count);
      const dt = jd - epochJd;
      for (let i = 0; i < count; i++) {
        const u = (u0[i] + uRate[i] * dt) % TWO_PI;
        out[i] = u < 0 ? u + TWO_PI : u;
      }
      return out;
    },
    stats: {
      /** The band holding 90% of the satellites; the rest are being raised or deorbited. */
      altitudeKm: [percentile(radii, 0.05) - EARTH_RADIUS_KM, percentile(radii, 0.95) - EARTH_RADIUS_KM],
      periodMin: percentile(periods, 0.5),
      speedKmS: Math.sqrt(EARTH_MU / percentile(radii, 0.5)),
    },
    /** Geocentric positions (km, equator-of-date frame) as x, y, z triples. */
    positionsKm(jd, out = new Float32Array(3 * count)) {
      const dt = jd - epochJd;
      for (let i = 0; i < count; i++) {
        const node = raan0[i] + raanRate[i] * dt;
        const u = u0[i] + uRate[i] * dt;
        const cn = Math.cos(node), sn = Math.sin(node);
        const cu = Math.cos(u), su = Math.sin(u) ;
        const r = a[i], q = su * cosI[i];
        out[3 * i] = r * (cn * cu - sn * q);
        out[3 * i + 1] = r * (sn * cu + cn * q);
        out[3 * i + 2] = r * su * sinI[i];
      }
      return out;
    },
  };
}

/**
 * How many satellites of each shell are outside Earth's shadow (a cylinder;
 * sunDir is a unit vector in the positions' frame, shell holds SHELLS indices).
 */
export function sunlitByShell(positionsKm, shell, sunDir) {
  const lit = SHELLS.map(() => 0);
  const r2 = EARTH_RADIUS_KM * EARTH_RADIUS_KM;
  for (let i = 0; i < shell.length; i++) {
    const x = positionsKm[3 * i], y = positionsKm[3 * i + 1], z = positionsKm[3 * i + 2];
    const along = x * sunDir[0] + y * sunDir[1] + z * sunDir[2];
    if (along >= 0 || x * x + y * y + z * z - along * along > r2) lit[shell[i]]++;
  }
  return lit;
}

/**
 * Scene-frame unit vectors of the equatorial axes of date (x toward the
 * equinox, z toward the celestial pole), the frame satellite elements use.
 * IAU 1976 precession; nutation (under 20″) is ignored.
 */
export function equatorOfDateInScene(jd) {
  const T = (jd - J2000_JD) / 36525;
  const ARCSEC = DEG / 3600;
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * ARCSEC;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * ARCSEC;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * ARCSEC;
  // J2000 → date: turn by ζ about the pole, tilt by θ, turn by z.
  const toDate = ([x0, y0, z0]) => {
    const x1 = x0 * Math.cos(zeta) - y0 * Math.sin(zeta);
    const y1 = x0 * Math.sin(zeta) + y0 * Math.cos(zeta);
    const x2 = x1 * Math.cos(theta) - z0 * Math.sin(theta);
    const z2 = x1 * Math.sin(theta) + z0 * Math.cos(theta);
    return [x2 * Math.cos(z) - y1 * Math.sin(z), x2 * Math.sin(z) + y1 * Math.cos(z), z2];
  };
  // The rotation is orthogonal, so the axes of date in J2000 are its rows.
  const cols = [toDate([1, 0, 0]), toDate([0, 1, 0]), toDate([0, 0, 1])];
  const axis = (k) => eclToScene(equToEcl([cols[0][k], cols[1][k], cols[2][k]]));
  return { x: axis(0), y: axis(1), z: axis(2) };
}
