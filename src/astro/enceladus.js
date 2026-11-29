// Saturn's moon Enceladus: its south polar vents and how hard they are blowing.
// Pure logic.
import { meanAnomaly } from './moons.js';
import { bodyDirection, seededRandom, tilted, grainArrays } from './plume.js';

const DEG = Math.PI / 180;
export const GM_KM3_S2 = 7.21;
// Semi-axes along the body frame's x (toward Saturn), y (pole) and z, km.
const AXES_KM = [256.6, 248.3, 251.4];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How strongly the vents are blowing, 0.3 to 1. Cassini saw the plume of ice
 * several times brighter near the far point of the orbit, where tides pull the
 * cracks open, than near the close point; it peaks a little after the far point.
 */
export function plumeActivity(jd) {
  const PEAK = 200 * DEG;
  return 0.65 + 0.35 * Math.cos(meanAnomaly('enceladus', jd) - PEAK);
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
      const aim = tilted(at, 25 * DEG * random() ** 2, 2 * Math.PI * random());
      jets.push({ stripe: stripe.name, at, aim, strength: 0.25 + 0.75 * random() ** 2 });
    }
  }
  return jets;
}

/** A unit vector near `aim`, scattered by about `spread` radians. */
function scatter(aim, spread, random) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const v = aim.map((x) => x + spread * gauss());
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
}

/**
 * The grains of ice that make up the plume (see grainArrays): a stream out of
 * each jet, and a thinner, wider curtain all along the stripes. Most are slower
 * than escape velocity (0.24 km/s) and would fall back; the fastest leave for
 * the E ring.
 */
export function plumeGrains({ perJet = 220, curtain = 9000, seed = 11 } = {}) {
  const random = seededRandom(seed);
  const jets = ventJets();
  const grains = grainArrays(jets.length * perJet + curtain, GM_KM3_S2, random);
  const add = (at, direction, speed, brightness) =>
    grains.add(at.map((x, k) => x * AXES_KM[k]), direction.map((x) => x * speed), brightness);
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
  return grains.done();
}
