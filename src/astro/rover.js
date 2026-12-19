// A Mars rover from launch to its latest drive: the flight to Mars along JPL's
// track, the landing, then the drive over the drawn ground. Pure logic, shared
// by the Curiosity and Perseverance scenarios.
import { createFlight, EARTH_DEPARTURE } from './flight.js';
import { createDrive } from './drive.js';
import { bodyPointKm, bodyToEcliptic, MARS } from './marsFixed.js';
import { lmstHours } from './marsTime.js';
import { heliocentricPositions } from './ephemeris.js';
import { MONTH_S } from './time.js';
import { mapHeliocentric, smoothstep, systemDistanceKm } from '../scale.js';

/** Seconds in a sol, Mars's day. */
export const SOL_S = 88775.244;
const SOL_DAYS = SOL_S / 86400;

const LANDING_SPEED = 10; // seconds a second through the entry, descent and landing
const LANDING_LEAD_DAYS = 10 / 1440; // from this long before the entry ...
const LANDING_TAIL_DAYS = 2 / 1440; // ... to this long after the landing
const NEAR_KM = [3e4, 4e5, 2e6]; // on the way: ten minutes, an hour, six hours a second within these of a planet
const SCREEN_M_PER_S = 300; // on the ground: about this far along the route each second on screen ...
const PACE_SOLS = 15; // ... by its average driving over this many sols either side
const SOLS_PER_S = [2, 60]; // ... between these whole numbers of sols a second

/**
 * data: a rover's bundled flight and drive (data/<rover>.json). `groundM(lat,
 * lon)` is the drawn ground's height (metres above Mars's mean level) and
 * `mastM` the height of the rover's mast, where its place is taken.
 *
 * Places take two times: `jd`, the clock's, which says how Mars is turned, and
 * `driveJd`, how far the rover has driven. They differ only while the light is
 * held (see src/scenarios/lightHold.js); the rover then glides (`smooth`).
 */
export function createRover(data, { groundM = () => 0, mastM = 2.2 } = {}) {
  const { launch: launchJd, entry: entryJd, landing: landingJd } = data.events;
  const drive = createDrive(data.drive, { ...data.site, landingJd });
  const flight = createFlight(data, {
    earth: EARTH_DEPARTURE,
    mars: { radiusKm: MARS.equatorialKm, blendKm: [5e5, 3e6], shownKm: (r) => systemDistanceKm('mars', r) },
  });

  /** The rover's mast-height point in Mars's body frame, km. */
  function surfaceBodyKm(driveJd, { smooth = false } = {}) {
    const { latDeg, lonDeg } = drive.placeAt(driveJd, { smooth });
    return bodyPointKm(latDeg, lonDeg, (groundM(latDeg, lonDeg) + mastM) / 1000);
  }

  /** How far the descent has bent from JPL's path onto the drawn landing site: 0 at the entry, 1 at the landing. */
  const landed = (jd) => smoothstep(entryJd, landingJd, jd);

  /** `from` (the flight's place) carried toward the rover's place on Mars, where Mars's centre is at `marsKm`. */
  function toGround(from, marsKm, jd, driveJd, smooth) {
    const w = landed(jd);
    if (w <= 0) return from;
    const offset = bodyToEcliptic(surfaceBodyKm(Math.max(driveJd, landingJd), { smooth }), jd);
    return [0, 1, 2].map((k) => from[k] + w * (marsKm[k] + offset[k] - from[k]));
  }

  /** True heliocentric position, ecliptic km. */
  function positionKm(jd, planets = heliocentricPositions(jd), { driveJd = jd, smooth = false } = {}) {
    const flown = jd < landingJd ? flight.positionKm(jd, planets) : planets.mars;
    return toGround(flown, planets.mars, jd, driveJd, smooth);
  }

  /** Position as shown at scale t, heliocentric ecliptic km. On the ground the rover is on Mars as Mars is shown. */
  function shownKm(jd, t, planets = heliocentricPositions(jd), { driveJd = jd, smooth = false } = {}) {
    const mars = mapHeliocentric(planets.mars, t);
    const flown = jd < landingJd ? flight.display(flight.positionKm(jd, planets), t, planets) : mars;
    return toGround(flown, mars, jd, driveJd, smooth);
  }

  /** Metres a sol the rover drives, on average, over PACE_SOLS either side of a time. */
  function averageDrivingM(driveJd) {
    const span = PACE_SOLS * SOL_DAYS;
    const from = Math.max(landingJd, driveJd - span), to = Math.min(drive.endJd, driveJd + span);
    if (to <= from) return 0;
    return (drive.placeAt(to).alongM - drive.placeAt(from).alongM) / ((to - from) / SOL_DAYS);
  }

  /**
   * Clock speed (simulated seconds a second) that makes the mission watchable.
   * On the way: a month a second, slower near a planet. Through the landing:
   * ten seconds a second. On the ground: a whole number of sols a second, so
   * that the rover covers much the same ground each second on screen and the
   * months it stood still pass quickly. `nearest` is the closest planet of the
   * flight ({ distanceKm }); `slowTo`, if given, caps the speed (near a step).
   */
  function paceSpeed({ jd, driveJd = jd, nearest, slowTo = Infinity }) {
    if (jd >= entryJd - LANDING_LEAD_DAYS && jd <= landingJd + LANDING_TAIL_DAYS) return Math.min(LANDING_SPEED, slowTo);
    if (jd < entryJd) {
      const { distanceKm } = nearest;
      const limit = distanceKm < NEAR_KM[0] ? 600 : distanceKm < NEAR_KM[1] ? 3600 : distanceKm < NEAR_KM[2] ? 21600 : MONTH_S;
      return Math.min(limit, slowTo);
    }
    const perSol = averageDrivingM(driveJd);
    const sols = perSol > 0 ? Math.round(SCREEN_M_PER_S / perSol) : SOLS_PER_S[1];
    return Math.min(Math.min(SOLS_PER_S[1], Math.max(SOLS_PER_S[0], sols)) * SOL_S, slowTo);
  }

  // The highest the rover has stood by the end of each drive, for the climb so far.
  const waypoints = data.drive.waypoints;
  const highestM = [];
  for (const w of waypoints) highestM.push(Math.max(w[5], highestM.at(-1) ?? -Infinity));
  function highestBy(driveJd) {
    let lo = 0, hi = waypoints.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (waypoints[mid][2] <= driveJd) lo = mid;
      else hi = mid - 1;
    }
    return highestM[lo];
  }

  /** The numbers on the card while on the ground. `jd` is the clock's time, for the hour at the rover. */
  function liveNumbers(jd, driveJd = jd) {
    return {
      sol: drive.solAt(driveJd),
      lmst: lmstHours(jd, data.site.lonDeg),
      odometerKm: drive.odometerAt(driveJd) / 1000,
      elevM: drive.elevAt(driveJd),
      climbedM: highestBy(driveJd) - waypoints[0][5],
    };
  }

  return {
    flight, drive, site: { ...data.site, landingJd },
    launchJd, entryJd, landingJd, endJd: drive.endJd,
    surfaceBodyKm, positionKm, shownKm, paceSpeed, liveNumbers,
    /** True once the rover stands on Mars. */
    onGround: (jd) => jd >= landingJd,
  };
}

const STEP_SLOW = [3 * SOL_DAYS, 3 * SOL_S]; // on the ground, Auto pace eases to three sols a second for three sols round a step

/**
 * The steps of a rover's mission in order, from a list of
 * `{ id, label, text }` with `sol` (the step is the end of that sol's drive)
 * or `jd`, or neither for the ids 'launch', 'landing' and 'today' (the last
 * drive in the data). Each step gets `jd`, the moment itself; `jumpJd`, where
 * the clock lands when it is picked; and `slow`, how Auto pace slows for it
 * (see milestoneSlow in flight.js).
 */
export function milestones(rover, list) {
  const waypoints = rover.drive.waypoints;
  const endOfSol = (sol) => {
    let at = waypoints[0];
    for (const w of waypoints) if (w[0] <= sol) at = w;
    return at[2];
  };
  return list.map((m) => {
    if (m.id === 'launch') return { ...m, jd: rover.launchJd, jumpJd: rover.launchJd, slow: [0.05, 600] };
    if (m.id === 'landing') return { ...m, jd: rover.landingJd, jumpJd: rover.entryJd - LANDING_LEAD_DAYS / 2 };
    const jd = m.id === 'today' ? rover.endJd : m.jd ?? endOfSol(m.sol);
    return { ...m, jd, jumpJd: jd, slow: jd < rover.landingJd ? [0.05, 600] : STEP_SLOW };
  });
}
