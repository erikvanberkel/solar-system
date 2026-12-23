// STS-31, April 1990: Discovery takes the Hubble Space Telescope up and lets it
// go. When things happened is from NASA's "STS-31 Space Shuttle Mission Report"
// (NSTS-08207, May 1990). It publishes no track, so the orbit is worked out from
// what it does say: its height and tilt, the pad it left from and when, and the
// runway it came back to and when. For the doors, the lift and the wings the
// report gives the order but no times; theirs are ours, in the daylight of the
// passes they belong to.
import { createIss } from './iss.js';
import { createCurve } from './curve.js';
import { earthFixedBasis, surfacePointKm } from './earthFixed.js';
import { EDWARDS } from './launchSite.js';
import { jdFromUTC } from './time.js';
import { eclToScene, equToEcl } from './frames.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { RE_KM as EARTH_KM, smoothstep } from '../scale.js';
import { add, angleBetween, cross, dot, len, scaled, sub, unit } from './vec3.js';

const april = (day, h, m, s = 0) => jdFromUTC(1990, 3, day, h, m, s);
const SECOND = 1 / 86400, MINUTE = 60 * SECOND;

export const STS31 = {
  liftoff: april(24, 12, 33, 50.99),
  boostersGone: april(24, 12, 35, 56.75),
  enginesOff: april(24, 12, 42, 22),
  tankGone: april(24, 12, 42, 39),
  inOrbit: april(24, 13, 21, 31.7),
  doors: april(24, 14, 18),
  lift: april(25, 15, 56),
  lifted: april(25, 16, 14),
  firstWing: april(25, 17, 46),
  stuck: april(25, 18, 14),
  freed: april(25, 19, 16),
  released: april(25, 19, 37, 51),
  doorsShut: april(29, 9, 20),
  fallHome: april(29, 12, 37, 36.05),
  airMet: april(29, 13, 19, 29.28),
  slowed: april(29, 13, 43, 36.25),
  landed: april(29, 13, 49, 56.25),
};

const RUNWAY_HEADING_DEG = 238.5; // runway 22 at Edwards, from true north

/**
 * The orbit Hubble was left in, as createIss takes it. Its plane goes over the
 * pad at lift-off; the place along it (half a lap past where the engines
 * stopped, when the orbit was made round) and the time a lap takes bring it to
 * the edge of the air 8,100 km short of Edwards when the report has it there.
 */
export const orbit1990 = createIss({ epochJd: april(24, 13, 19), incDeg: 28.45, raanDeg: 229.62, argLatDeg: 254, revPerDay: 14.84715 });

const DEG = Math.PI / 180;
const { equatorialRadiusKm: RE, polarRadiusKm: RP } = BODY_BY_ID.earth;
const between = (from, to, jd) => smoothstep(from, to, jd);
const mix = (a, b, w) => a + (b - a) * w;
const lerp = (a, b, w) => a.map((x, k) => mix(x, b[k], w));

// --- The fall home ---

const AIR_KM = 122; // where a shuttle was said to meet the air
/** Seconds after it met the air: height and way still to go over the ground, km, as shuttles came down: round the circle too. */
const ENTRY = [
  [0, AIR_KM, 8140], [300, 82, 5920], [600, 72.5, 3800], [900, 63, 1930], [1200, 45, 650], [1447, 25.3, 128],
  [1600, 12.6, 43], [1740, 4.4, 12.6], [1800, 0.55, 3.2], [1818, 0.05, 1], [1827, 0, 0],
];
const entryHeight = createCurve(ENTRY.map(([s, h]) => [s, h]));
const entryToGo = createCurve(ENTRY.map(([s, , d]) => [s, d]));
const FINAL_KM = 11; // the last stretch, straight at the runway
const CIRCLE_KM = 5.8; // the circle it turned on to line up with it

/** Latitude and longitude (as surfacePointKm takes them) of a direction from Earth's centre, in Earth's own axes. */
const latLonOf = ([m, e, p]) => ({ lat: Math.atan2(p / RP, Math.hypot(m, e) / RE) / DEG, lon: Math.atan2(e, m) / DEG });
const FIXED = { meridian: [1, 0, 0], east: [0, 1, 0], pole: [0, 0, 1] };
const toFixed = (v, b) => [dot(v, b.meridian), dot(v, b.east), dot(v, b.pole)];

/** The way home over the ground, { lat, lon } with `toGo` km left: straight for a circle beside the runway's line, round it, and in. */
const wayHome = (() => {
  const from = unit(toFixed(orbit1990.positionKm(STS31.airMet), earthFixedBasis(STS31.airMet)));
  const runway = unit(surfacePointKm(EDWARDS.lat, EDWARDS.lon, FIXED));
  const north = unit(sub([0, 0, 1], scaled(runway, runway[2]))), east = cross(north, runway);
  // Round the runway, in km east and north of it.
  const place = ([e, n]) => unit(add(add(runway, east, e / EARTH_KM), north, n / EARTH_KM));
  const heading = [Math.sin(RUNWAY_HEADING_DEG * DEG), Math.cos(RUNWAY_HEADING_DEG * DEG)];
  const left = ([e, n]) => [-n, e];
  const lineUp = heading.map((x) => -FINAL_KM * x);
  const along = (a, b, share) => { const whole = angleBetween(a, b); return add(scaled(a, Math.sin((1 - share) * whole)), b, Math.sin(share * whole)); };
  /** The circle on one side of the runway's line (1 left, -1 right): where the straight way meets it, and how far round it goes from there. */
  const circle = (side) => {
    const middle = lineUp.map((x, k) => x + side * CIRCLE_KM * left(heading)[k]);
    let meets = middle, way = heading;
    for (let i = 0; i < 6; i++) { // where the way touches the circle depends a little on where it is headed
      const end = place(meets), before = along(from, end, 0.999);
      const d = sub(end, scaled(before, 1 / len(before)));
      const l = Math.hypot(dot(d, east), dot(d, north));
      way = [dot(d, east) / l, dot(d, north) / l];
      meets = middle.map((x, k) => x - side * CIRCLE_KM * left(way)[k]);
    }
    const turn = side * Math.atan2(way[0] * heading[1] - way[1] * heading[0], way[0] * heading[0] + way[1] * heading[1]);
    return { side, middle, meets: place(meets), way, round: turn < 0 ? turn + 2 * Math.PI : turn };
  };
  const { side, middle, meets, way, round } = [circle(1), circle(-1)].sort((a, b) => a.round - b.round)[0];
  const bendKm = CIRCLE_KM * round;
  return (toGo) => {
    if (toGo <= FINAL_KM) return latLonOf(place(heading.map((x) => -toGo * x)));
    if (toGo <= FINAL_KM + bendKm) {
      const a = side * (round - (toGo - FINAL_KM) / CIRCLE_KM), c = Math.cos(a), s = Math.sin(a);
      const now = [way[0] * c - way[1] * s, way[0] * s + way[1] * c]; // the way it is flying
      return latLonOf(place(middle.map((x, k) => x - side * CIRCLE_KM * left(now)[k])));
    }
    return latLonOf(along(from, meets, 1 - (toGo - FINAL_KM - bendKm) / (ENTRY[0][2] - FINAL_KM - bendKm)));
  };
})();

const entryPlace = (jd) => {
  const s = Math.min(1827, Math.max(0, (jd - STS31.airMet) / SECOND));
  const { lat, lon } = wayHome(entryToGo.at(s));
  return surfacePointKm(lat, lon, earthFixedBasis(jd), entryHeight.at(s));
};

/**
 * Discovery on its way down through the air at jd, until it stands at Edwards:
 * `km` from Earth's centre (scene axes), its height and way to go (km), its
 * speed over the ground (km/s), and unit vectors `ahead`, the way it flies over the ground, and `up`.
 */
export function entryAt(jd) {
  const s = Math.min(1827, Math.max(0, (jd - STS31.airMet) / SECOND));
  const km = entryPlace(jd), basis = earthFixedBasis(jd);
  // A second either way, over the ground as it lies now.
  const s0 = Math.min(1826, Math.max(1, s));
  const [a, b] = [s0 - 1, s0 + 1].map((at) => {
    const { lat, lon } = wayHome(entryToGo.at(at));
    return surfacePointKm(lat, lon, basis, entryHeight.at(at));
  });
  const speedKmS = jd < STS31.landed ? len(sub(b, a)) / 2 : 0;
  return { km, heightKm: entryHeight.at(s), toGoKm: entryToGo.at(s), speedKmS, ahead: unit(sub(b, a)), up: unit(km) };
}

/** Where Discovery is at jd, km from Earth's centre in the scene's axes: in its orbit, falling out of it, coming home, and then at Edwards. */
export function discoveryKm(jd) {
  if (jd >= STS31.airMet) return entryPlace(jd);
  const km = orbit1990.positionKm(jd);
  if (jd <= STS31.fallHome) return km;
  const u = (jd - STS31.fallHome) / (STS31.airMet - STS31.fallHome);
  const start = entryPlace(STS31.airMet), endKm = len(start);
  // It sinks slowly at first, being thrown half round the Earth.
  return scaled(km, mix(1, endKm / len(orbit1990.positionKm(STS31.airMet)), u * u * (1.6 - 0.6 * u)));
}

/** Discovery's axes in orbit (unit vectors, scene): `y` its nose, the way it flies, `z` out of its cargo bay, away from Earth, `x` to its right. */
export function orbitAxes(jd) {
  const km = orbit1990.positionKm(jd), z = unit(km);
  const x = unit(cross(sub(orbit1990.positionKm(jd + SECOND), km), z));
  return { x, y: cross(z, x), z };
}

// --- What happens in the cargo bay, in metres along Discovery's own axes ---

/** How far each door is open, 0 to 1: the right one first, as it was; shut in the other order. */
export function doorsAt(jd) {
  const open = (from) => between(from, from + 1.2 * MINUTE, jd);
  return {
    right: open(STS31.doors) * (1 - open(STS31.doorsShut + 1.5 * MINUTE)),
    left: open(STS31.doors + 1.5 * MINUTE) * (1 - open(STS31.doorsShut)),
  };
}

const HUBBLE_STOWED = { at: [0, -0.7, 0], tilt: 0 };
/** Where the arm held Hubble up to let it go: standing over the bay, looking away from Discovery. */
export const HUBBLE_HELD = { at: [0, 5.5, 10.5], tilt: Math.PI / 2 };

/** Hubble while Discovery has it: `at` its middle, and `tilt` from lying along the bay (0) to standing over it. */
export function hubbleAt(jd) {
  const u = Math.min(1, Math.max(0, (jd - STS31.lift) / (STS31.lifted - STS31.lift)));
  const up = smoothstep(0, 0.6, u), over = smoothstep(0.42, 1, u);
  return {
    at: [0, mix(HUBBLE_STOWED.at[1], HUBBLE_HELD.at[1], over), mix(HUBBLE_STOWED.at[2], HUBBLE_HELD.at[2], up)],
    tilt: HUBBLE_HELD.tilt * over,
  };
}

/**
 * Hubble's solar wings: how far the masts have swung out from along its body
 * (`swing`), and how far each wing is unrolled, 0 to 1. The second stopped
 * part of the way, and came out on the third try.
 */
export function wingsAt(jd) {
  const after = (from, minutes) => between(from, from + minutes * MINUTE, jd);
  const left = 0.34 * between(STS31.stuck - 3 * MINUTE, STS31.stuck, jd);
  return {
    swing: after(STS31.firstWing - 12 * MINUTE, 6),
    right: after(STS31.firstWing, 5),
    left: left + (1 - left) * between(STS31.freed - 5 * MINUTE, STS31.freed, jd),
  };
}

const ARM = { shoulder: [-2.743, 8.153, 1.143], upper: 6.096, lower: 6.096, hand: 2.659 };
const STOWED_HAND = { tip: [ARM.shoulder[0], ARM.shoulder[1] - ARM.upper - ARM.lower - ARM.hand, ARM.shoulder[2]], into: [0, -1, 0] };
const GRIP = { at: [-1.1, 1, 1.1], into: [Math.SQRT1_2, 0, -Math.SQRT1_2] }; // on Hubble's side, in its own axes
const ELBOW_OUT = unit([-0.55, 0, 0.83]);

/** A place or direction of Hubble's own axes in Discovery's, for its tilt. */
export const tilted = ([x, y, z], tilt) => {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [x, y * c - z * s, y * s + z * c];
};

/** The elbow and wrist of an arm of two booms that reaches from `shoulder` for `target`, bent toward `out`; stretched out if it is too far. */
export function bendArm(shoulder, target, out, upper, lower) {
  const way = sub(target, shoulder), far = Math.min(len(way), (upper + lower) * 0.99999);
  const dir = unit(way);
  const side = unit(sub(out, scaled(dir, dot(out, dir))));
  const along = (upper * upper - lower * lower + far * far) / (2 * far);
  return {
    elbow: add(add(shoulder, dir, along), side, Math.sqrt(Math.max(0, upper * upper - along * along))),
    wrist: add(shoulder, dir, far),
  };
}

/**
 * The robot arm at jd: the ends of its two booms and its hand, in metres along
 * Discovery's axes, and whether it holds Hubble. It lies along the left sill
 * until it reaches for Hubble, and goes back there once it has let go.
 */
export function armAt(jd) {
  const { at, tilt } = hubbleAt(Math.min(jd, STS31.released));
  const grip = { tip: add(at, tilted(GRIP.at, tilt)), into: tilted(GRIP.into, tilt) };
  const reach = between(STS31.lift - 25 * MINUTE, STS31.lift - 4 * MINUTE, jd) * (1 - between(STS31.released + 2 * MINUTE, STS31.released + 22 * MINUTE, jd));
  const back = 2.2 * between(STS31.released, STS31.released + 50 * SECOND, jd) + 2.2 * (1 - between(STS31.lift - 9 * MINUTE, STS31.lift - 4 * MINUTE, jd));
  const into = reach > 0 && reach < 1 ? unit(lerp(STOWED_HAND.into, grip.into, reach)) : [STOWED_HAND.into, grip.into][Math.round(reach)];
  const away = add(grip.tip, grip.into, -back);
  // Over an arc, up and out, clear of the sill and of Hubble.
  const wish = add(lerp(STOWED_HAND.tip, away, reach), ELBOW_OUT, 10 * reach * (1 - reach));
  const { elbow, wrist } = bendArm(ARM.shoulder, add(wish, into, -ARM.hand), ELBOW_OUT, ARM.upper, ARM.lower);
  return {
    shoulder: ARM.shoulder, elbow, wrist, tip: add(wrist, into, ARM.hand),
    holds: jd >= STS31.lift - 4 * MINUTE && jd <= STS31.released,
  };
}

// --- After Hubble is let go ---

const AHEAD_KM = 75; // Discovery waited some 40 nautical miles off, in case it had to come back
const KM_PER_LAP = 2 * Math.PI * len(orbit1990.positionKm(STS31.released));

/** Where Hubble is at jd (as discoveryKm), as long as the orbit of 1990 says so: held by Discovery, then drifting off from it. */
export function hubbleKm(jd) {
  const { x, y, z } = orbitAxes(jd);
  const { at } = hubbleAt(jd);
  const s = Math.max(0, (jd - STS31.released) / SECOND);
  const base = jd <= STS31.released ? discoveryKm(jd)
    : orbit1990.positionKm(jd + (AHEAD_KM * (1 - Math.exp(-((s / 20000) ** 2))) / KM_PER_LAP) * (orbit1990.periodMinutes * MINUTE));
  // A nudge of Discovery's small thrusters sets them drifting apart.
  const up = 0.35 * (1 - Math.exp(-s / 1100)) * Math.exp(-s / 20000);
  return add(add(add(base, x, at[0] / 1000), y, at[1] / 1000), z, at[2] / 1000 + up);
}

// --- Which way they face ---

// How far Discovery's nose is lifted from the way it flies, round its wings, in degrees: turned round for the
// braking burn, tail first and upside down; then belly first into the air, and lower as it slows down.
const PITCH = createCurve([
  [STS31.fallHome - 25 * MINUTE, 0], [STS31.fallHome - 8 * MINUTE, 180], [STS31.fallHome + 6 * MINUTE, 180], [STS31.fallHome + 24 * MINUTE, 41],
  [STS31.airMet + 14 * MINUTE, 41], [STS31.slowed, 13], [STS31.landed - 40 * SECOND, 8], [STS31.landed, 9], [STS31.landed + 30 * SECOND, 0],
]);

/** Discovery's axes at jd (unit vectors, scene): `x` to its right, `y` its nose, `z` out of its cargo bay. */
export function attitudeAt(jd) {
  let { x, y: ahead, z: up } = orbitAxes(jd);
  if (jd >= STS31.airMet) {
    const at = entryAt(jd);
    up = at.up;
    x = unit(cross(at.ahead, up));
    ahead = cross(up, x);
  }
  const a = PITCH.at(jd) * DEG, c = Math.cos(a), s = Math.sin(a);
  return { x, y: add(scaled(ahead, c), up, s), z: add(scaled(up, c), ahead, -s) };
}

/** A direction in the sky, from its right ascension and declination in degrees. */
const fromRaDec = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
/** The direction (scene) of the galaxy its repaired sight was first shown on. */
export const M100 = eclToScene(equToEcl(fromRaDec(185.729, 15.822)));
let releasedAxes = null;
/** Hubble's axes once it is free (unit vectors, scene): `y` the way it looks. It keeps still while Discovery is near; after that it looks at M100, its wings to the Sun. */
export function hubbleAxesAt(jd) {
  if (jd <= STS31.landed) {
    releasedAxes ??= (() => {
      const { x, y, z } = attitudeAt(STS31.released), { tilt } = hubbleAt(STS31.released);
      const turnedBy = (v) => { const [a, b, c] = tilted(v, tilt); return add(add(scaled(x, a), y, b), z, c); };
      return { x: turnedBy([1, 0, 0]), y: turnedBy([0, 1, 0]), z: turnedBy([0, 0, 1]) };
    })();
    return releasedAxes;
  }
  const sun = orbit1990.sunDir(jd);
  const z = unit(add(sun, M100, -dot(sun, M100)));
  return { x: cross(M100, z), y: M100, z };
}

/** A place (km from Earth's centre, scene axes) at `at`, carried along by the turning Earth to jd. */
export function overGround(km, at, jd) {
  const [m, e, p] = toFixed(km, earthFixedBasis(at)), { meridian, east, pole } = earthFixedBasis(jd);
  return add(add(scaled(meridian, m), east, e), pole, p);
}

// --- The story, for the scenario's card ---

const HOUR = 60 * MINUTE;
/** The steps of the flight: when each starts, and what is told of it. */
export const STEPS = [
  {
    id: 'orbit', label: 'In orbit', jd: STS31.inOrbit,
    text: 'Discovery lifted off from Cape Canaveral at 12:33 UTC on 24 April 1990 with the Hubble Space Telescope in its cargo bay and five people on board: Loren Shriver, Charles Bolden, Bruce McCandless, Steven Hawley and Kathryn Sullivan. A five-minute burn of its engines, the longest until then, put it in an orbit more than 610 km up: higher than a shuttle had ever been, so that Hubble would stay up for years.',
  },
  {
    id: 'doors', label: 'The doors open', jd: STS31.doors - 0.5 * MINUTE,
    text: 'A shuttle opens its cargo doors soon after it gets to orbit, whatever it carries: they are lined with the radiators that keep it cool. Hubble fills the bay, 13.2 m long and 4.3 m across, with a hand’s breadth to spare round it.',
  },
  {
    id: 'lift', label: 'Hubble is lifted out', jd: STS31.lift - 12 * MINUTE,
    text: 'On the second day Steven Hawley takes hold of the 11-tonne telescope with the 15 m robot arm and lifts it out of the bay, slowly, with little room on either side. NASA’s report gives no times for this; the ones here are an estimate.',
  },
  {
    id: 'wings', label: 'Its wings unroll', jd: STS31.firstWing - 13 * MINUTE,
    text: 'Hubble’s solar wings unroll like blinds. The first does; the second stops part of the way. McCandless and Sullivan wait in the airlock in their spacesuits, ready to go out and crank it by hand, while engineers on the ground find that a sensor is stopping it for no reason. Switched off, the third try works.',
  },
  {
    id: 'release', label: 'Hubble is let go', jd: STS31.released - 45 * SECOND,
    text: 'At 19:37:51 UTC on 25 April 1990 the arm lets go, and Hubble flies on its own over the Pacific. Discovery backs off with two short burns, and for two days waits some 75 km away, in case it has to come back to help.',
  },
  {
    id: 'home', label: 'Discovery comes home', jd: STS31.fallHome - 12 * MINUTE,
    text: 'On 29 April Discovery turns its engines forward and brakes for nearly five minutes. From so high up it takes 42 minutes to fall to the air, which it meets belly first at 25 times the speed of sound, wrapped in glowing gas. Half an hour later it touches down as a glider at Edwards Air Force Base in California, at 13:49:56 UTC.',
  },
];
/** The step the flight is in at jd: the last one begun; null before the first. */
export const stepAt = (jd) => STEPS.findLast((s) => jd >= s.jd - 1e-9) ?? null;

// How fast the clock runs through what there is to see (simulated seconds a second); in between, a lap takes some ten seconds.
const PACES = [
  [STS31.inOrbit - HOUR, STS31.inOrbit + 2.5 * MINUTE, 20],
  [STS31.doors - MINUTE, STS31.doors + 4 * MINUTE, 15],
  [STS31.lift - 26 * MINUTE, STS31.lifted + 3 * MINUTE, 60],
  [STS31.firstWing - 14 * MINUTE, STS31.firstWing + 6 * MINUTE, 60],
  [STS31.stuck - 4 * MINUTE, STS31.stuck + 4 * MINUTE, 30],
  [STS31.freed - 6 * MINUTE, STS31.freed + MINUTE, 30],
  [STS31.released - MINUTE, STS31.released + 2 * MINUTE, 5],
  [STS31.released + 2 * MINUTE, STS31.released + 25 * MINUTE, 60],
  [STS31.fallHome - 26 * MINUTE, STS31.airMet, 90],
  [STS31.airMet, STS31.landed + HOUR, 30],
];
export const paceAt = (jd) => PACES.find(([from, to]) => jd >= from && jd < to)?.[2] ?? 600;

const BEFORE = {
  id: 'before',
  text: 'Discovery lifts off from Cape Canaveral at 12:33 UTC on 24 April 1990, with the Hubble Space Telescope in its cargo bay. Until then there is nothing of the flight to see: pick a step to go there.',
};
const CLIMB = {
  id: 'climb',
  text: 'Discovery is on its way up: the guided tour shows its climb. Its orbit is worked out from NASA’s mission report, which gives no track.',
};
/** What there is to tell at jd, { id, text }: the step the flight is in, or what comes before the first. */
export const storyAt = (jd) => stepAt(jd) ?? (jd < STS31.liftoff ? BEFORE : CLIMB);
