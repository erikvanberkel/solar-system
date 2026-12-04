// Juno's flight, placed in the app's solar system. Pure logic: where the
// spacecraft is, how fast the clock should run to make its years of long
// orbits round Jupiter watchable, and the milestones along the way.
import {
  createFlight, createOrbitAround, encountersFrom, nearestDays, easedCap, keptFor, EARTH_DEPARTURE,
} from './flight.js';
import { heliocentricPositions } from './ephemeris.js';
import { bodyOrientation } from './rotation.js';
import { dateFromJd, nicestSpeed, MONTH_S } from './time.js';
import { dot, len, sub } from './vec3.js';
import { mapMoon, systemDistanceKm } from '../scale.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatThousands as thousands } from '../ui/format.js';

export { currentMilestone, milestoneSlow } from './flight.js';

export const JUPITER_RADIUS_KM = BODY_BY_ID.jupiter.equatorialRadiusKm;

/** The big moons a close flyby (within 10,000 km) is looked for at; Juno has made none of Callisto. */
export const MOONS = ['io', 'europa', 'ganymede', 'callisto'];

/** Where one of Jupiter's moons is shown at scale t, in Jupiter's system scale. */
const shownInJupiterSystem = (id) => (planets, t) => mapMoon('jupiter', planets.jupiter, sub(planets[id], planets.jupiter), t);

/**
 * How the flight is hung on each body it came close to (see createFlight):
 * leaving Earth, the Earth flyby, and Jupiter for the years in orbit, whose
 * system has a scale of its own. Jupiter's blend lies beyond the farthest
 * orbit, so the whole mission there is followed around it. The moons come
 * after Jupiter: near one, the path around Jupiter is hung on the app's moon
 * (within 2,500 km of the real one at Juno's flybys) and shown at its real
 * distance from it.
 */
const ENCOUNTER_AT = {
  earth: EARTH_DEPARTURE,
  jupiter: { radiusKm: JUPITER_RADIUS_KM, blendKm: [2e7, 6e7], shownKm: (r) => systemDistanceKm('jupiter', r) },
  ...Object.fromEntries(MOONS.map((id) => [id, {
    radiusKm: BODY_BY_ID[id].equatorialRadiusKm, blendKm: [3e4, 1.5e5], holdKm: [2e4, 4e5], shownAt: shownInJupiterSystem(id),
  }])),
};
const ORDER = ['earth', 'jupiter', ...MOONS];

/**
 * Height (km) above body `id` of a point at `rel` from its centre at time jd,
 * the body flattened along its pole as the app draws it: Jupiter is 4,600 km
 * narrower pole to pole than across the equator.
 */
function heightAbove(id, rel, jd) {
  const { equatorialRadiusKm: a, polarRadiusKm: b } = BODY_BY_ID[id];
  const r = len(rel);
  if (a === b) return r - a;
  const s = dot(rel, bodyOrientation(id, jd).pole) / r; // sine of the latitude
  return r - 1 / Math.sqrt((1 - s * s) / a ** 2 + (s * s) / b ** 2);
}

/** Juno's flight, from its JPL tracks. */
export function createJuno(data) {
  const flight = createFlight(data, encountersFrom(data.tracks, ENCOUNTER_AT, ORDER));
  const { events } = data;
  const around = createOrbitAround(data.tracks.jupiter);
  const moonFlybys = MOONS.flatMap((moon) => events[moon].map((f) => f.jd));
  return {
    ...flight,
    events,
    arrivalJd: events.arrival.jd,
    endJd: events.end,
    /** Height above a body's surface (Jupiter's cloud tops), km, the body flattened as the app draws it. */
    aboveKm(id, jd, planets = heliocentricPositions(jd)) {
      return heightAbove(id, sub(flight.positionKm(jd, planets), planets[id]), jd);
    },
    /** Speed relative to Jupiter, km/s (in orbit). */
    speedAroundJupiterKmS: around.speedKmS,
    /** How fast it is sweeping round Jupiter, radians per second (in orbit). */
    angularRateAroundJupiter: around.angularRate,
    /** Whether the clock paces by the sweep round Jupiter (see paceSpeed): from half a year before arrival. */
    aroundJupiter: around.reached,
    /** How far (days) the nearest close moon flyby is from jd. */
    moonFlybyDays: (jd) => nearestDays(moonFlybys, jd),
    /** How many orbits it has finished by jd: the number NASA gives the last pass closest to Jupiter. */
    orbits: (jd) => Math.max(0, events.perijoves.filter((p) => p.jd <= jd).length - 1),
  };
}

const STOP_LINGER_DAYS = 0.1; // a stop stays the next one this long after it is passed

/**
 * Where Juno is heading next at time jd, as { body, jd }: the Earth flyby,
 * then Jupiter; in orbit, the next pass closest to Jupiter or close flyby of
 * a moon, whichever comes first. Null once none is left.
 */
export function nextStop(events, jd) {
  return stopsOf(events).find((s) => s.jd + STOP_LINGER_DAYS > jd && s.jd < events.end) ?? null;
}

/** The flight's stops in order, worked out once for each set of events. */
const stopsOf = keptFor((events) => [
  { body: 'earth', jd: events.earth.jd },
  ...events.perijoves.map((p) => ({ body: 'jupiter', jd: p.jd })),
  ...MOONS.flatMap((moon) => events[moon].map((f) => ({ body: moon, jd: f.jd }))),
].sort((a, b) => a.jd - b.jd));

// Around Jupiter, on screen: a radian of the sweep round the planet takes at most this long.
const SECONDS_PER_RADIAN = 0.07;
const FLYBY_SPEED = 3600; // through a close pass of a moon

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable.
 * On the way out: slow through the Earth flyby, a month a second otherwise.
 * Around Jupiter (`aroundJupiter`, from half a year before arrival) the clock
 * runs to keep the sweep round the planet steady on screen, as for Cassini
 * round Saturn, so an orbit takes a second or two however long it really
 * takes, and slows for each close pass of a moon (`moonFlybyDays`, how far in
 * time the nearest is). `nearest` is the closest body the flight passes
 * ({ id, distanceKm }); `slowTo`, if given, caps the speed (near a milestone).
 */
export function paceSpeed({ nearest, aroundJupiter = false, angularRate = 0, moonFlybyDays = Infinity, slowTo = Infinity }) {
  const { distanceKm } = nearest;
  let limit = MONTH_S;
  if (aroundJupiter) limit = Math.min(1 / (SECONDS_PER_RADIAN * angularRate), easedCap(moonFlybyDays, 0, FLYBY_SPEED));
  else if (distanceKm < 3e4) limit = 600;
  else if (distanceKm < 4e5) limit = 3600;
  else if (distanceKm < 2e6) limit = 21600;
  return nicestSpeed(Math.min(limit, slowTo, MONTH_S));
}

const LEAD_DAYS = 0.5; // the Earth flyby milestone starts this long before the closest approach
const MOON_LEAD_DAYS = 10 / 1440; // and a moon flyby's this long before: Juno passes them at 18 to 30 km/s

/** A moon flyby's moment, where its milestone jumps to, and how Auto pace slows for it. */
const flybyTiming = (f) => ({ jd: f.jd, jumpJd: f.jd - MOON_LEAD_DAYS, slow: [0.01, 120] });

const longDate = (jd) => dateFromJd(jd).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * The milestones of Juno's flight (see createJuno) in order, ending today
 * (`nowJd`, or the end of JPL's path if that comes first). `jd` is the moment
 * itself, `jumpJd` where the clock lands when you pick it, and `slow` how long
 * either side of it (days) Auto pace slows to `speed`.
 */
export function milestones(juno, nowJd) {
  const { events } = juno;
  const { arrival, earth } = events;
  const [ganymede] = events.ganymede;
  const [europa] = events.europa;
  const [io1, io2] = events.io;
  const up = (id, f) => thousands(Math.round(juno.aboveKm(id, f.jd)));
  return [
    {
      id: 'launch', label: 'Launch', jd: events.launch, jumpJd: events.launch, slow: [0.05, 600],
      text: 'Lifted off from Cape Canaveral on 5 August 2011 on an Atlas V, the first spacecraft sent to Jupiter to run on sunlight alone. Its three 9 m wings of solar cells make 14 kW at Earth but only about 500 W at Jupiter, where sunlight is 25 times weaker. Its rocket could not send it straight there: it would loop out past Mars and come back to Earth for speed.',
    },
    {
      id: 'earth', label: 'Earth flyby', jd: earth.jd, jumpJd: earth.jd - LEAD_DAYS, slow: [0.05, 600],
      text: `Two engine burns out beyond Mars in 2012 brought it back past Earth on 9 October 2013, ${up('earth', earth)} km above the ocean off South Africa. It came away 7.3 km/s faster, on course for Jupiter. Radio amateurs round the world sent it a "HI" in Morse code, which its Waves instrument picked up as it went by.`,
    },
    {
      id: 'arrival', label: 'Arrival at Jupiter', jd: arrival.jd, jumpJd: arrival.jd - 0.3, slow: [0.08, 900],
      text: `On 4 July 2016 in America, 5 July in UTC, after five years and 2.8 billion km, it fired its main engine for 35 minutes and was caught in a 53-day orbit over Jupiter's poles, passing ${thousands(Math.round(juno.aboveKm('jupiter', arrival.jd) / 100) * 100)} km above the clouds at ${Math.round(arrival.speedKmS)} km/s. A burn to cut the orbit to 14 days was called off over sticking valves in the fuel system, so it kept its long loops.`,
    },
    {
      id: 'ganymede', label: 'Ganymede flyby', ...flybyTiming(ganymede),
      text: `On 7 June 2021 it passed ${up('ganymede', ganymede)} km above Ganymede, the largest moon in the solar system and the only one with a magnetic field of its own: the closest look since Galileo in 2000. The moon's pull cut Juno's orbit from 53 days to 43.`,
    },
    {
      id: 'europa', label: 'Europa flyby', ...flybyTiming(europa),
      text: `On 29 September 2022 it skimmed ${up('europa', europa)} km over Europa's cracked ice at ${europa.speedKmS.toFixed(1)} km/s, the closest since Galileo in 2000, photographing the shell over the moon's ocean in a strip of sharp pictures. The pass cut its orbit to 38 days.`,
    },
    {
      id: 'io1', label: 'Io flyby', ...flybyTiming(io1),
      text: `On 30 December 2023 it came within ${up('io', io1)} km of Io, the most volcanic world known, its surface remade by hundreds of volcanoes: the closest any spacecraft had come in more than twenty years.`,
    },
    {
      id: 'io2', label: 'Second Io flyby', ...flybyTiming(io2),
      text: `Back past Io on 3 February 2024, ${up('io', io2)} km up, it photographed Loki Patera, a lake of lava 200 km long whose cooled crust shines like glass, and a sharp peak NASA nicknamed Steeple Mountain. The two passes cut its orbit to 33 days.`,
    },
    {
      id: 'today', label: 'Today', jd: Math.min(nowJd, events.end),
      text: `NASA extended its mission to September 2025 and has announced nothing since, but it has flown on: in 2026 its team was still reporting new results, and its closest passes climb higher with each orbit. JPL's path is as flown to ${longDate(events.flownUntil)}, and its plan after that.`,
    },
  ].map((m) => ({ jumpJd: m.jd, ...m }));
}
