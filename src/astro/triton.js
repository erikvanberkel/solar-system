// Neptune's moon Triton: the geysers Voyager 2 saw on 25 August 1989. Pure logic.
import { bodyDirection, seededRandom } from './plume.js';
import { bodyOrientation } from './rotation.js';
import { moonLight } from './moons.js';

export const RADIUS_KM = 1353.4;

/**
 * The two best-seen eruptions, at the places the IAU gazetteer gives them
 * (latitude, EAST longitude, degrees). Each was a dark column about 8 km high,
 * a kilometre or so across at most, whose cloud then drifted more than 100 km
 * downwind, to the west (Soderblom and others, Science, 1990). Nobody has
 * looked closely since; the app shows them at every date.
 */
export const GEYSERS = [
  { name: 'Hili', lat: -57, lonE: 35, heightKm: 8, trailKm: 110 },
  { name: 'Mahilani', lat: -50.5, lonE: 359.5, heightKm: 8, trailKm: 140 },
];

/** Share of each grain's life spent rising up the column; the rest, drifting. */
export const RISING = 0.2;

/**
 * Unit vectors at a geyser, in the body frame: `up` out of the ground, `west`
 * downwind along it, and `north`.
 */
export function geyserFrame({ lat, lonE }) {
  const up = bodyDirection(lat, lonE);
  const east = bodyDirection(0, lonE + 90);
  const north = [
    up[1] * east[2] - up[2] * east[1],
    up[2] * east[0] - up[0] * east[2],
    up[0] * east[1] - up[1] * east[0],
  ];
  return { up, west: east.map((x) => -x), north };
}

/** Names of the geysers that have the Sun up over them at jd. */
export function geysersInDaylight(jd) {
  const { pole, meridian } = bodyOrientation('triton', jd);
  // East of the prime meridian: the body frame's -z.
  const east = [
    pole[1] * meridian[2] - pole[2] * meridian[1],
    pole[2] * meridian[0] - pole[0] * meridian[2],
    pole[0] * meridian[1] - pole[1] * meridian[0],
  ];
  const { toSun, sunlight } = moonLight('triton', jd);
  return GEYSERS.filter((g) => {
    const [x, y, z] = geyserFrame(g).up;
    const height = toSun.reduce((sum, s, k) => sum + s * (x * meridian[k] + y * pole[k] - z * east[k]), 0);
    return sunlight > 0 && height > 0.05;
  }).map((g) => g.name);
}

/**
 * Where a grain is, `age` of the way through its life (0…1): { height,
 * downwind, across } in km. `spread` is its own pair of offsets, each −1…1.
 * It shoots up the column, slowing as it goes, then rides the wind level,
 * its cloud widening as it goes.
 */
export function grainPlace(geyser, age, spread) {
  const rising = Math.min(1, age / RISING);
  const drift = Math.max(0, (age - RISING) / (1 - RISING));
  const wide = 0.4 + 11 * Math.sqrt(drift);
  return {
    height: geyser.heightKm * (1 - (1 - rising) ** 2) + spread[1] * 1.2 * Math.sqrt(drift),
    downwind: geyser.trailKm * drift,
    across: spread[0] * wide,
  };
}

/**
 * The dust of both geysers. Per grain, `grain` takes four numbers: which geyser,
 * where in its life it starts (0…1), and its two offsets (−1…1).
 */
export function geyserGrains({ perGeyser = 5000, seed = 3 } = {}) {
  const random = seededRandom(seed);
  const gauss = () => Math.max(-1, Math.min(1, 0.45 * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())));
  const count = GEYSERS.length * perGeyser;
  const grain = new Float32Array(4 * count);
  for (let i = 0; i < count; i++) {
    grain.set([Math.floor(i / perGeyser), ((i % perGeyser) + random()) / perGeyser, gauss(), gauss()], 4 * i);
  }
  return { count, grain };
}
