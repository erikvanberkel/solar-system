// Saturn's moon Enceladus: where it is, whether it is in Saturn's shadow, where
// its south polar vents are and how hard they are blowing. Pure logic.
import { bodyOrientation, IAU } from './rotation.js';
import { planetHeliocentric } from './ephemeris.js';
import { J2000_JD } from './time.js';

const DEG = Math.PI / 180;

export const SEMI_MAJOR_KM = 238_040;
export const ECCENTRICITY = 0.0047;
export const PERIOD_DAYS = 360 / IAU.enceladus.W[1];
// Prime meridian rate of Dione, the moon whose pull keeps Enceladus' orbit oval.
const DIONE_W = [357.6, 131.5349316];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Mean anomaly (radians): 0 at the closest point to Saturn. Enceladus circles
 * twice for every orbit of Dione, and that resonance holds its closest point at
 * twice Dione's longitude less its own, so the anomaly is twice the difference
 * of the two longitudes.
 */
export function meanAnomaly(jd) {
  const d = jd - J2000_JD;
  const [w0, rate] = IAU.enceladus.W;
  const degrees = 2 * (w0 + rate * d - (DIONE_W[0] + DIONE_W[1] * d));
  return (((degrees % 360) + 360) % 360) * DEG;
}

/**
 * Position relative to Saturn's centre, km, ecliptic J2000 (within about 1°).
 * Enceladus keeps one face to Saturn, so on average the planet lies along its
 * prime meridian; the oval orbit swings it a little ahead and behind.
 */
export function enceladusOffsetKm(jd) {
  const { pole, meridian } = bodyOrientation('enceladus', jd);
  const M = meanAnomaly(jd);
  const swing = 2 * ECCENTRICITY * Math.sin(M);
  const away = meridian.map((x) => -x);
  const ahead = cross(pole, away);
  const r = SEMI_MAJOR_KM * (1 - ECCENTRICITY * Math.cos(M));
  return away.map((x, k) => r * (Math.cos(swing) * x + Math.sin(swing) * ahead[k]));
}

/**
 * How strongly the vents are blowing, 0.3 to 1. Cassini saw the plume of ice
 * several times brighter near the far point of the orbit, where tides pull the
 * cracks open, than near the close point; it peaks a little after the far point.
 */
export function plumeActivity(jd) {
  const PEAK = 200 * DEG;
  return 0.65 + 0.35 * Math.cos(meanAnomaly(jd) - PEAK);
}

const SATURN_EQUATOR_KM = 60268;
const SATURN_POLE_KM = 54364;
const PENUMBRA_KM = 600;

/**
 * Share of sunlight reaching a point `offset` km from Saturn's centre: 0 inside
 * the planet's shadow, 1 clear of it. `toSun` is a unit vector, `pole` Saturn's
 * (the planet is flattened along it).
 */
export function saturnShadowLight(offset, toSun, pole) {
  // Stretch along the pole until the globe is a sphere.
  const k = SATURN_EQUATOR_KM / SATURN_POLE_KM - 1;
  const round = (v) => v.map((x, i) => x + k * dot(v, pole) * pole[i]);
  const p = round(offset);
  const s = round(toSun);
  const l = Math.hypot(...s);
  const along = dot(p, s) / l;
  if (along >= 0) return 1; // on the Sun's side of the planet
  const miss = Math.hypot(...p.map((x, i) => x - (along * s[i]) / l));
  return Math.min(1, Math.max(0, (miss - SATURN_EQUATOR_KM) / PENUMBRA_KM + 0.5));
}

/**
 * The light on Enceladus at jd: `toSun` and `toSaturn` (unit vectors, ecliptic),
 * `sunlight` (0 in eclipse … 1) and `saturnPhase`, the lit share of the Saturn
 * that its night side sees.
 */
export function enceladusLight(jd) {
  const offset = enceladusOffsetKm(jd);
  const saturn = planetHeliocentric('saturn', jd);
  const r = Math.hypot(...saturn);
  const toSun = saturn.map((x) => -x / r);
  const d = Math.hypot(...offset);
  const toSaturn = offset.map((x) => -x / d);
  return {
    toSun,
    toSaturn,
    sunlight: saturnShadowLight(offset, toSun, bodyOrientation('saturn', jd).pole),
    saturnPhase: (1 - dot(toSun, toSaturn)) / 2,
  };
}

/**
 * The four "tiger stripes", fractures near the south pole that the jets come
 * from, traced on the Cassini map (PIA18435) as [latitude, east longitude]
 * degrees. `activity` is their rough share of the jets.
 */
export const TIGER_STRIPES = [
  {
    name: 'Alexandria Sulcus', activity: 0.5,
    points: [[-71.6, 183.1], [-72.4, 188.2], [-73.3, 193.9], [-74.1, 201.3], [-75.8, 211.6], [-76.4, 218.0], [-76.4, 225.0], [-75.8, 238.0], [-74.7, 248.2], [-73.4, 255.3], [-72.0, 260.0]],
  },
  {
    name: 'Cairo Sulcus', activity: 0.75,
    points: [[-71.5, 156.0], [-74.0, 157.8], [-75.9, 162.0], [-76.9, 170.0], [-77.7, 179.4], [-79.4, 184.6], [-80.7, 192.0], [-81.7, 204.0], [-82.7, 216.0], [-83.8, 227.0], [-83.1, 247.0], [-81.5, 258.0], [-80.6, 268.0], [-79.3, 273.0], [-78.7, 279.0]],
  },
  {
    name: 'Baghdad Sulcus', activity: 1,
    points: [[-72.0, 135.0], [-73.7, 132.7], [-75.8, 130.2], [-78.8, 129.5], [-81.3, 129.0], [-83.4, 128.0], [-85.6, 128.0], [-87.0, 127.0], [-88.4, 135.0], [-89.1, 175.0], [-88.8, 326.0], [-86.8, 321.0], [-84.9, 318.0], [-82.6, 317.0], [-80.4, 317.0], [-77.9, 318.0], [-74.2, 321.0]],
  },
  {
    name: 'Damascus Sulcus', activity: 1,
    points: [[-70.1, 117.0], [-72.3, 111.0], [-74.4, 108.0], [-76.4, 99.4], [-78.8, 90.0], [-80.8, 78.0], [-81.7, 64.0], [-81.5, 48.0], [-81.2, 37.0], [-78.8, 29.0], [-76.4, 23.5], [-73.0, 17.0], [-70.9, 15.0]],
  },
];

/**
 * Unit vector in a body's own frame (+Y north pole, +X prime meridian, east
 * toward −Z, as three.js lays a map on a sphere).
 */
export function bodyDirection(latDeg, lonEastDeg) {
  const c = Math.cos(latDeg * DEG);
  return [c * Math.cos(lonEastDeg * DEG), Math.sin(latDeg * DEG), -c * Math.sin(lonEastDeg * DEG)];
}

/** A repeatable random number generator (mulberry32), 0 ≤ x < 1. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/** A point `u` (0…1) of the way along a stripe, as a unit vector in the body frame. */
function pointAlong(stripe, u) {
  const dirs = stripe.points.map(([lat, lon]) => bodyDirection(lat, lon));
  const lengths = dirs.slice(1).map((d, i) => angleBetween(dirs[i], d));
  let left = u * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const f = Math.min(1, left / lengths[i]);
  const v = dirs[i].map((x, k) => x + f * (dirs[i + 1][k] - x));
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
}

/**
 * Jets spread along the stripes, more on the busier ones (Cassini counted about
 * a hundred; their exact places here are drawn at random along the cracks).
 * Each is { stripe, at: surface direction, aim: unit vector it fires along,
 * strength 0.25…1 }, all in the body frame. Most fire close to straight up, some
 * lean as far as 25°.
 */
export function ventJets(count = 100, seed = 7) {
  const random = seededRandom(seed);
  const total = TIGER_STRIPES.reduce((sum, s) => sum + s.activity, 0);
  const jets = [];
  for (const stripe of TIGER_STRIPES) {
    const n = Math.round((count * stripe.activity) / total);
    for (let i = 0; i < n; i++) {
      const at = pointAlong(stripe, (i + random()) / n);
      const tilt = 25 * DEG * random() ** 2;
      const turn = 2 * Math.PI * random();
      const side = Math.abs(at[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
      const u = cross(at, side);
      const ul = Math.hypot(...u);
      const e1 = u.map((x) => x / ul);
      const e2 = cross(at, e1);
      const aim = at.map((x, k) => Math.cos(tilt) * x + Math.sin(tilt) * (Math.cos(turn) * e1[k] + Math.sin(turn) * e2[k]));
      jets.push({ stripe: stripe.name, at, aim, strength: 0.25 + 0.75 * random() ** 2 });
    }
  }
  return jets;
}

export const GM_KM3_S2 = 7.21;
/** The longest flight drawn: after an hour the grains have thinned out of sight. */
export const MAX_FLIGHT_S = 3600;
// Semi-axes along the body frame's x (toward Saturn), y (pole) and z, km.
const AXES_KM = [256.6, 248.3, 251.4];

/**
 * Seconds a grain thrown from `from` (km) at `velocity` (km/s) flies before it
 * falls back to the height it left, at most MAX_FLIGHT_S.
 */
export function flightSeconds(from, velocity) {
  const p = [...from];
  const v = [...velocity];
  const start = Math.hypot(...p);
  const STEP = 10;
  const pull = () => {
    const r = Math.hypot(...p);
    for (let k = 0; k < 3; k++) v[k] -= ((GM_KM3_S2 * p[k]) / r ** 3) * (STEP / 2);
  };
  for (let t = STEP; t <= MAX_FLIGHT_S; t += STEP) {
    pull();
    for (let k = 0; k < 3; k++) p[k] += v[k] * STEP;
    pull();
    if (Math.hypot(...p) < start) return t;
  }
  return MAX_FLIGHT_S;
}

/** A unit vector near `aim`, scattered by about `spread` radians. */
function scatter(aim, spread, random) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const v = aim.map((x) => x + spread * gauss());
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
}

/**
 * The grains of ice that make up the plume, in the body frame: a stream out of
 * each jet, and a thinner, wider curtain all along the stripes. Per grain,
 * `origin` (km) and `velocity` (km/s) take three numbers each and `grain` three:
 * where in its flight it starts (0…1), its brightness, and its flight time (s).
 * Most are slower than escape velocity (0.24 km/s) and would fall back; the
 * fastest leave for the E ring.
 */
export function plumeGrains({ perJet = 220, curtain = 9000, seed = 11 } = {}) {
  const random = seededRandom(seed);
  const jets = ventJets();
  const count = jets.length * perJet + curtain;
  const origin = new Float32Array(3 * count);
  const velocity = new Float32Array(3 * count);
  const grain = new Float32Array(3 * count);
  let n = 0;
  function add(at, direction, speed, brightness) {
    const from = at.map((x, k) => x * AXES_KM[k]);
    const v = direction.map((x) => x * speed);
    origin.set(from, 3 * n);
    velocity.set(v, 3 * n);
    grain.set([random(), brightness, flightSeconds(from, v)], 3 * n);
    n++;
  }
  for (const jet of jets) {
    for (let i = 0; i < perJet; i++) {
      const fast = random() < 0.2;
      const speed = fast ? 0.2 + 0.2 * random() : 0.06 + 0.14 * random();
      add(jet.at, scatter(jet.aim, 0.05, random), speed, jet.strength);
    }
  }
  const total = TIGER_STRIPES.reduce((sum, s) => sum + s.activity, 0);
  let given = 0;
  TIGER_STRIPES.forEach((stripe, i) => {
    const share = i === TIGER_STRIPES.length - 1 ? curtain - given : Math.round((curtain * stripe.activity) / total);
    given += share;
    for (let j = 0; j < share; j++) {
      const at = pointAlong(stripe, random());
      add(at, scatter(at, 0.22, random), 0.04 + 0.12 * random(), 0.35);
    }
  });
  return { count, origin, velocity, grain };
}
