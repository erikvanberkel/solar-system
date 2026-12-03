// Cassini's flight, placed in the app's solar system. Pure logic: where the
// spacecraft is, how fast the clock should run to make thirteen years of
// orbits watchable, and the milestones along the way.
import { createFlight } from './flight.js';
import { createTrack } from './trajectory.js';
import { jdFromDate, nicestSpeed } from './time.js';
import { saturnSystemDistanceKm, mapInSaturnSystem, SATURN_RADIUS_KM } from '../scale.js';

export { currentMilestone } from './flight.js';
export { SATURN_RADIUS_KM };

const shownInSaturnSystem = (id) => (planets, t) => mapInSaturnSystem(planets[id], t, planets.saturn);

/**
 * How the flight is hung on each body it came close to (see createFlight):
 * leaving Earth, the two Venus flybys, the Earth flyby, Jupiter, and Saturn
 * for the years in orbit, whose system has a scale of its own. Saturn's blend
 * lies beyond the farthest orbit, so the whole tour is followed around it. The
 * moons come after Saturn: near one, the path around Saturn is hung on the
 * app's moon (within a couple of thousand km of the real one) and shown at its
 * real distance from it.
 */
const ENCOUNTER_AT = {
  earth: { radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] },
  venus: { radiusKm: 6051.8, blendKm: [5e5, 2.5e6], clearRadii: [1.3, 3] },
  jupiter: { radiusKm: 71492, blendKm: [1.5e7, 6e7], clearRadii: [1.3, 3] },
  saturn: { radiusKm: SATURN_RADIUS_KM, blendKm: [2e7, 6e7], shownKm: saturnSystemDistanceKm },
  titan: { radiusKm: 2574.7, blendKm: [3e4, 1.5e5], holdKm: [2e4, 4e5], shownAt: shownInSaturnSystem('titan') },
  enceladus: { radiusKm: 252.1, blendKm: [5e3, 4e4], holdKm: [1e4, 5e4], shownAt: shownInSaturnSystem('enceladus') },
};
const ORDER = ['earth', 'venus', 'jupiter', 'saturn', 'titan', 'enceladus'];

/** The tracks' names are the body's, numbered when there are several (venus1, titan17). */
const bodyOf = (track) => track.replace(/\d+$/, '');

/** Cassini's flight, from its JPL tracks. */
export function createCassini(data) {
  const encounters = Object.keys(data.tracks)
    .filter((name) => name !== 'sun')
    .map((track) => ({ body: bodyOf(track), track, ...ENCOUNTER_AT[bodyOf(track)] }))
    .sort((a, b) => ORDER.indexOf(a.body) - ORDER.indexOf(b.body));
  const flight = createFlight(data, encounters);
  const { events } = data;
  const around = createTrack(data.tracks.saturn);
  const moonFlybys = [...events.titan, ...events.enceladus].map((f) => f.jd);
  const stateAround = (jd) => around.state(Math.min(Math.max(jd, around.start + 1e-6), around.end - 1e-6));
  return {
    ...flight,
    events,
    arrivalJd: events.arrival.jd,
    endJd: events.end,
    /** Speed relative to Saturn, km/s (in orbit). */
    speedAroundSaturnKmS: (jd) => Math.hypot(...stateAround(jd).v),
    /** How fast it is sweeping round Saturn, radians per second (in orbit). */
    angularRateAroundSaturn(jd) {
      const { p, v } = stateAround(jd);
      const h = Math.hypot(p[1] * v[2] - p[2] * v[1], p[2] * v[0] - p[0] * v[2], p[0] * v[1] - p[1] * v[0]);
      return h / (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
    },
    /** Whether the clock paces by the sweep round Saturn (see paceSpeed): from half a year before arrival. */
    aroundSaturn: (jd) => jd > around.start,
    /** How far (days) the nearest close flyby of Titan or Enceladus is from jd. */
    moonFlybyDays(jd) {
      let best = Infinity;
      for (const f of moonFlybys) best = Math.min(best, Math.abs(f - jd));
      return best;
    },
    /** How many times it has passed closest to Saturn by jd. */
    orbits: (jd) => events.periapses.filter((p) => p.jd <= jd).length,
    /** How many close flybys of the moon it has made by jd. */
    flybys: (moon, jd) => events[moon].filter((f) => f.jd <= jd).length,
  };
}

const STOP_LINGER_DAYS = 0.5; // a stop stays the next one this long after it is passed

/**
 * Where Cassini is heading next at time jd, as { body, jd }: on the way out
 * the next planet, Saturn itself until it arrives; in orbit, the next close
 * flyby of Titan or Enceladus. Null once none is left.
 */
export function nextStop(events, jd) {
  const stops = [
    ...events.venus.map((f) => ({ body: 'venus', jd: f.jd })),
    { body: 'earth', jd: events.earth.jd },
    { body: 'jupiter', jd: events.jupiter.jd },
    { body: 'saturn', jd: events.arrival.jd },
    ...events.titan.map((f) => ({ body: 'titan', jd: f.jd })),
    ...events.enceladus.map((f) => ({ body: 'enceladus', jd: f.jd })),
  ].sort((a, b) => a.jd - b.jd);
  return stops.find((s) => s.jd + STOP_LINGER_DAYS > jd && s.jd < events.end) ?? null;
}

const MONTH_S = 31557600 / 12;
// Around Saturn, on screen: a radian of the sweep round the planet takes at most this long.
const SECONDS_PER_RADIAN = 0.12;
const FLYBY_SPEED = 10800; // through a close pass of a moon
// The clock eases toward a slow stretch so it cannot step over it in one
// frame: this many seconds on screen from anywhere to it, at the most.
const EASE_S = 0.1;

/** A speed cap of `speed` within `days` of a moment, easing off outside: `fromDays` is how far from it the clock is. */
const easedCap = (fromDays, days, speed) => Math.max(speed, ((Math.abs(fromDays) - days) * 86400) / EASE_S);

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable.
 * On the way out: slow through each flyby, a month a second in between.
 * Around Saturn (`aroundSaturn`, from half a year before arrival) the clock
 * runs to keep the sweep round the planet steady on screen, as for Parker
 * round the Sun, so a loop takes about a second however long it really takes,
 * and slows for each close pass of a moon (`moonFlybyDays`, how far in time
 * the nearest is). `nearest` is the closest body the flight passes
 * ({ id, distanceKm }); `slowTo`, if given, caps the speed (near a milestone).
 */
export function paceSpeed({ nearest, aroundSaturn = false, angularRate = 0, moonFlybyDays = Infinity, slowTo = Infinity }) {
  const { id, distanceKm } = nearest;
  let limit = MONTH_S;
  if (aroundSaturn) limit = Math.min(1 / (SECONDS_PER_RADIAN * angularRate), easedCap(moonFlybyDays, 0, FLYBY_SPEED));
  else if (distanceKm < 3e4) limit = 600;
  else if (distanceKm < 4e5) limit = 3600;
  else if (distanceKm < 2e6) limit = 21600;
  else if (id === 'jupiter' && distanceKm < 2e7) limit = 86400;
  else if (id === 'jupiter' && distanceKm < 6e7) limit = 604800;
  return nicestSpeed(Math.min(limit, slowTo, MONTH_S));
}

const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
export const HUYGENS_RELEASE_JD = utc(2004, 11, 25, 2, 0);
const HUYGENS_LANDING_JD = utc(2005, 0, 14, 11, 38);
const SMILE_JD = utc(2013, 6, 19, 21, 27);
const PLUME_JD = utc(2015, 9, 28, 15, 22); // its deepest dive through the plume (not its lowest pass) // the first of the pictures, taken from inside Saturn's shadow
const LEAD_DAYS = 0.5; // a flyby milestone starts this long before the closest approach
const thousands = (n) => Math.round(n).toLocaleString('en-US');

/**
 * Cassini's milestones in order. `jd` is the moment itself, `jumpJd` where
 * the clock lands when you pick it, and `slow` how long either side of it
 * (days) Auto pace slows to `speed`.
 */
export function milestones(events) {
  const [venus1, venus2] = events.venus;
  const arrival = events.arrival;
  const plume = events.enceladus.find((f) => Math.abs(f.jd - PLUME_JD) < 1); // E21
  const finale = events.periapses.find((p) => p.jd > utc(2017, 3, 25) && p.distanceKm < 1.1 * SATURN_RADIUS_KM);
  const lastTitan = events.titan[events.titan.length - 1];
  const up = (f, radiusKm) => thousands(f.distanceKm - radiusKm);
  return [
    {
      id: 'launch', label: 'Launch', jd: events.launch, jumpJd: events.launch, slow: [0.05, 600],
      text: 'Lifted off from Cape Canaveral on 15 October 1997 on a Titan IVB/Centaur, carrying the European Space Agency\'s Huygens probe. At 5.7 tonnes, more than half of it fuel, it was too heavy to fly straight to Saturn: it would borrow speed from Venus twice, then Earth and Jupiter.',
    },
    {
      id: 'venus1', label: 'Venus flyby', jd: venus1.jd, jumpJd: venus1.jd - LEAD_DAYS, slow: [0.05, 600],
      text: `Passed ${up(venus1, 6051.8)} km above Venus on 26 April 1998, the first of four gravity assists, and was flung onto a wider orbit round the Sun that brought it back to Venus fourteen months later.`,
    },
    {
      id: 'venus2', label: 'Second Venus flyby', jd: venus2.jd, jumpJd: venus2.jd - LEAD_DAYS, slow: [0.05, 600],
      text: `Passed ${up(venus2, 6051.8)} km above Venus on 24 June 1999, which aimed it straight back at Earth.`,
    },
    {
      id: 'earth', label: 'Earth flyby', jd: events.earth.jd, jumpJd: events.earth.jd - LEAD_DAYS, slow: [0.05, 600],
      text: `Swept ${up(events.earth, 6378.1)} km over the Pacific on 18 August 1999, at 19 km/s, and on out toward Jupiter. Its plutonium power source had made the pass a subject of public protest; NASA put the chance of it hitting Earth below one in a million.`,
    },
    {
      id: 'jupiter', label: 'Jupiter flyby', jd: events.jupiter.jd, jumpJd: events.jupiter.jd - 20, slow: [3, 86400],
      text: `Passed ${(events.jupiter.distanceKm / 1e6).toFixed(1)} million km from Jupiter on 30 December 2000, the last push toward Saturn. For six months it watched Jupiter alongside the Galileo orbiter, there since 1995.`,
    },
    {
      id: 'arrival', label: 'Arrival at Saturn', jd: arrival.jd, jumpJd: arrival.jd - 0.3, slow: [0.08, 900],
      text: `On 1 July 2004, after nearly seven years, it climbed through the ring plane in the gap between the F and G rings, then fired its main engine for 96 minutes to brake into orbit. It came within ${thousands(arrival.distanceKm - SATURN_RADIUS_KM)} km of Saturn's clouds, closer than it would come again until its last months.`,
    },
    {
      id: 'huygens', label: 'Huygens lands on Titan', jd: HUYGENS_LANDING_JD, jumpJd: HUYGENS_LANDING_JD - 0.15, slow: [0.1, 1800],
      text: 'Released on Christmas Day 2004, the Huygens probe parachuted through Titan\'s haze on 14 January 2005 for two and a half hours and landed on damp ground strewn with rounded ice pebbles: the farthest landing ever made. Cassini, flying past, relayed its data home.',
    },
    {
      id: 'smile', label: 'The Day the Earth Smiled', jd: SMILE_JD, jumpJd: SMILE_JD - 0.3, slow: [0.3, 3600],
      text: 'On 19 July 2013, from inside Saturn\'s shadow, it photographed the backlit planet and its rings with Earth a pale dot 1.4 billion km beyond. People had been told in advance, and many waved at Saturn.',
    },
    {
      id: 'plume', label: 'Through Enceladus\'s plume', jd: plume.jd, jumpJd: plume.jd - 0.04, slow: [0.01, 120],
      text: `In 2005 Cassini found jets of water shooting from cracks at Enceladus's south pole, fed by an ocean under the ice. On 28 October 2015 it dived through them ${up(plume, 248.3)} km above the surface, its deepest pass, and tasted hydrogen: a sign of hot water reacting with rock on the ocean floor.`,
    },
    {
      id: 'finale', label: 'The Grand Finale', jd: finale.jd, jumpJd: finale.jd - 0.15, slow: [0.05, 600],
      text: `Low on fuel, it was steered to end inside Saturn so it could never crash into Titan or Enceladus, which might harbour life. A last pass by Titan on 22 April 2017, ${up(lastTitan, 2574.7)} km up, sent it into 22 dives through the 2,000 km gap between the rings and the planet, the first on 26 April, ${thousands(finale.distanceKm - SATURN_RADIUS_KM)} km above the clouds.`,
    },
    {
      id: 'end', label: 'Into Saturn', jd: events.end, jumpJd: events.end - 0.1, slow: [0.04, 300],
      text: `On 15 September 2017 it plunged into Saturn's atmosphere at ${Math.round(events.endSpeedKmS)} km/s, sending data to the last, and burned up like a meteor. Its last signal, 83 minutes on the way, reached Earth at 11:55 UTC.`,
    },
  ];
}

/** The speed cap at time jd from the milestones (see milestones), easing off away from them. */
export function milestoneSlow(list, jd) {
  let cap = Infinity;
  for (const m of list) if (m.slow) cap = Math.min(cap, easedCap(jd - m.jd, ...m.slow));
  return cap;
}
