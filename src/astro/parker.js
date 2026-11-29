// Parker Solar Probe's flight, placed in the app's solar system. Pure logic:
// where the probe is, how fast the clock should run to make its loops round
// the Sun watchable, and the milestones along the way.
import { createFlight } from './flight.js';
import { AU_KM } from './ephemeris.js';
import { jdFromDate, nicestSpeed } from './time.js';

export { currentMilestone } from './flight.js';

export const SUN_GM = 1.32712440018e11; // km³/s²
export const SOLAR_RADIUS_KM = 695700;
const VENUS_RADIUS_KM = 6051.8;

/**
 * Where Parker came close to a planet (see createFlight): leaving Earth, and
 * the seven Venus flybys, each with its own track. Venus's blend sits well
 * inside its tracks, which reach out about 7 million km.
 */
export const ENCOUNTERS = [
  { body: 'earth', track: 'earth', radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] },
  ...[1, 2, 3, 4, 5, 6, 7].map((k) => ({
    body: 'venus', track: `venus${k}`, radiusKm: VENUS_RADIUS_KM, blendKm: [1e6, 5e6], clearRadii: [1.3, 3],
  })),
];

/** Parker's flight; after JPL's data ends (in 2030) it carries on round its last orbit. */
export function createParker(data) {
  const flight = createFlight(data, ENCOUNTERS, { orbitMu: SUN_GM });
  return {
    ...flight,
    events: data.events,
    /** How fast it is sweeping round the Sun, radians per second. */
    angularRate(jd) {
      const { p, v } = flight.heliocentricState(jd);
      const h = Math.hypot(p[1] * v[2] - p[2] * v[1], p[2] * v[0] - p[0] * v[2], p[0] * v[1] - p[1] * v[0]);
      return h / (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
    },
    /** How many times it has passed closest to the Sun by jd. */
    passes(jd) {
      return data.events.perihelia.filter((p) => p.jd <= jd).length;
    },
  };
}

const STOP_LINGER_DAYS = 1; // a stop stays the next one this long after it is passed

/**
 * Where Parker is heading next at time jd: the next Venus flyby or pass by
 * the Sun, whichever comes first, as { body: 'venus' | 'sun', jd }. A stop
 * stays the next one for a day after it is passed. Past the last pass in the
 * data it is the Sun, with no time known (jd null).
 */
export function nextStop(events, jd) {
  const stops = [
    ...events.venus.map((f) => ({ body: 'venus', jd: f.jd })),
    ...events.perihelia.map((p) => ({ body: 'sun', jd: p.jd })),
  ].sort((a, b) => a.jd - b.jd);
  return stops.find((s) => s.jd + STOP_LINGER_DAYS > jd) ?? { body: 'sun', jd: null };
}

/** How many times stronger sunlight is at sunDistanceKm than at Earth. */
export function sunlightFactor(sunDistanceKm) {
  return (AU_KM / sunDistanceKm) ** 2;
}

// On screen, at most; rounding the speed down to a nice one makes a loop round the Sun take about 20 s.
const SECONDS_PER_RADIAN = 2;

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable.
 * Parker sweeps round the Sun hundreds of times faster at its closest than at
 * its farthest, so the clock runs to keep that sweep steady on screen: every
 * orbit takes about the same time, half of it in the dive past the Sun. Near
 * Earth or Venus it slows further for the flyby. Launch to today plays in
 * about 13 minutes.
 */
export function paceSpeed({ angularRate, nearestKm }) {
  let limit = 1 / (SECONDS_PER_RADIAN * angularRate);
  if (nearestKm < 6e4) limit = Math.min(limit, 600);
  else if (nearestKm < 4e5) limit = Math.min(limit, 3600);
  else if (nearestKm < 2e6) limit = Math.min(limit, 21600);
  return nicestSpeed(limit);
}

const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const CORONA_JD = utc(2021, 3, 28, 9, 33); // Kasper et al., Physical Review Letters 127, 255101 (2021)
const FLYBY_LEAD_DAYS = 0.5;
const PASS_LEAD_DAYS = 2;
const thousands = (n) => Math.round(n).toLocaleString('en-US');
const millions = (km, digits = 1) => `${(km / 1e6).toFixed(digits)} million km`;

/** The flight's milestones in order. `jd` is the moment itself, `jumpJd` where the clock lands when you pick it. */
export function milestones(events, nowJd) {
  const venus = events.venus;
  const last = venus[venus.length - 1];
  const [first] = events.perihelia;
  const closest = events.perihelia.find((p) => p.jd > last.jd);
  const list = [
    {
      id: 'launch', label: 'Launch', jd: events.launch,
      text: 'Lifted off from Cape Canaveral on 12 August 2018 on a Delta IV Heavy with an extra third stage. To fall to the Sun a spacecraft must shed most of the 30 km/s it shares with Earth; the rocket began the job and Venus will do the rest. It is named after Eugene Parker, who predicted the solar wind in 1958 and, aged 91, watched it go.',
    },
    {
      id: 'venus1', label: 'First Venus flyby', jd: venus[0].jd, jumpJd: venus[0].jd - FLYBY_LEAD_DAYS,
      text: `Passed ${thousands(venus[0].distanceKm - VENUS_RADIUS_KM)} km above Venus on 3 October 2018. Venus's pull brakes it a little in its orbit, so the next pass dips closer to the Sun. Seven flybys over six years bring it in step by step.`,
    },
    {
      id: 'firstPass', label: 'First pass by the Sun', jd: first.jd, jumpJd: first.jd - PASS_LEAD_DAYS,
      text: `On 29 October 2018 it came closer to the Sun than any spacecraft before, beating Helios 2's record from 1976. A week later it made its first pass: ${millions(first.distanceKm)} from the Sun's centre at ${Math.round(first.speedKmS)} km/s.`,
    },
    {
      id: 'corona', label: 'Into the corona', jd: CORONA_JD, jumpJd: CORONA_JD - 0.5,
      text: 'On 28 April 2021, about 13 million km from the Sun, it crossed into the corona proper: below the boundary inside which the Sun\'s magnetic field still rules its plasma, and beyond which the plasma breaks free as the solar wind. It stayed below for five hours, the first spacecraft to touch the Sun\'s atmosphere.',
    },
    {
      id: 'venus7', label: 'Last Venus flyby', jd: last.jd, jumpJd: last.jd - FLYBY_LEAD_DAYS,
      text: `Skimmed ${thousands(last.distanceKm - VENUS_RADIUS_KM)} km above Venus on 6 November 2024, the closest of its seven flybys. It lowered Parker's closest approach to the Sun for the last time.`,
    },
    {
      id: 'closest', label: 'Closest pass', jd: closest.jd, jumpJd: closest.jd - PASS_LEAD_DAYS,
      text: `On 24 December 2024 it passed ${millions(closest.distanceKm - SOLAR_RADIUS_KM, 2)} above the Sun's surface at ${Math.round(closest.speedKmS)} km/s (${thousands(Math.round(closest.speedKmS * 3.6) * 1000)} km/h), faster than anything people have ever made. It was out of contact; on 26 December a beacon tone confirmed it had come through.`,
    },
    {
      id: 'today', label: 'Today', jd: nowJd,
      text: 'Its planned mission ended with the 24th pass in June 2025, but it has flown on in the same orbit, diving past the Sun every 88 days.',
    },
  ];
  return list.map((m) => ({ jumpJd: m.jd, ...m }));
}
