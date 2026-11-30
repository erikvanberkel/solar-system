// A Voyager's flight, placed in the app's solar system. Pure logic: where the
// spacecraft is at a given time, how fast the clock should run to make the
// flight watchable, and Voyager 1's milestones along the way (Voyager 2's are
// in voyager2.js).
import { createFlight } from './flight.js';
import { AU_KM } from './ephemeris.js';
import { jdFromDate } from './time.js';

export { currentMilestone } from './flight.js';

/**
 * How the flight is hung on each planet a Voyager came close to (see
 * createFlight); a planet's track in the data has the planet's name. Saturn's
 * clearance keeps the path outside the rings, which end at 2.33 radii.
 * Neptune's is tight: Voyager 2 really passed at 1.18 radii, over its north pole.
 */
const ENCOUNTER_AT = {
  earth: { radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] },
  jupiter: { radiusKm: 71492, blendKm: [3e6, 3e7], clearRadii: [1.3, 3] },
  saturn: { radiusKm: 60268, blendKm: [3e6, 3e7], clearRadii: [2.2, 3.6] },
  uranus: { radiusKm: 25559, blendKm: [3e6, 3e7], clearRadii: [1.3, 3] },
  neptune: { radiusKm: 24764, blendKm: [3e6, 3e7], clearRadii: [1.1, 3] },
};

/**
 * A Voyager's flight, from its JPL tracks: around the Sun, and around Earth
 * and every planet it visited. After the data ends it coasts on in a straight line.
 */
export function createVoyager(data) {
  const encounters = Object.keys(data.tracks).filter((name) => name !== 'sun').map((body) => ({ body, track: body, ...ENCOUNTER_AT[body] }));
  return { ...createFlight(data, encounters), events: data.events };
}

const STOP_LINGER_DAYS = 5; // a planet stays the next stop this long after it is passed

/** The flybys in the order flown: [[planet, { jd, distanceKm }], …]. */
const flybys = (events) => Object.entries(events).filter(([, e]) => e && typeof e === 'object').sort((p, q) => p[1].jd - q[1].jd);

/**
 * The planet a Voyager is heading for at time jd, as { body, jd } (the closest
 * approach), or null once the last one is behind it. A planet stays the next
 * stop for a few days after it is passed.
 */
export function nextStop(events, jd) {
  for (const [body, e] of flybys(events)) if (jd < e.jd + STOP_LINGER_DAYS) return { body, jd: e.jd };
  return null;
}

const YEAR_S = 31557600;
const MONTH_S = YEAR_S / 12;

/**
 * Clock speed (simulated seconds per second, from the speed ladder) that makes
 * the flight watchable: slow through a flyby, fast across the empty stretches,
 * fastest once no flyby is left ahead (flybyAhead: whether nextStop still gives one).
 */
export function paceSpeed({ nearestKm, sunDistanceKm, flybyAhead = false }) {
  if (nearestKm < 1.5e6) return 3600;
  if (nearestKm < 1.2e7) return 21600;
  if (nearestKm < 4e7) return 86400;
  if (sunDistanceKm < 12 * AU_KM) return 604800;
  return flybyAhead ? MONTH_S : YEAR_S;
}

const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
export const LEAD_DAYS = 1.5; // a flyby milestone starts this long before the closest approach

/** Voyager 1's milestones in order. `jd` is the moment itself, `jumpJd` where the clock lands when you pick it. */
export function milestones(events, nowJd) {
  const list = [
    {
      id: 'launch', label: 'Launch', jd: events.launch,
      text: 'Lifted off from Cape Canaveral on a Titan IIIE-Centaur on 5 September 1977, two weeks after its twin Voyager 2, on a faster route to Jupiter.',
    },
    {
      id: 'jupiter', label: 'Jupiter flyby', jd: events.jupiter.jd, jumpJd: events.jupiter.jd - LEAD_DAYS,
      text: 'Passed 349,000 km from Jupiter\'s centre on 5 March 1979 and found erupting volcanoes on its moon Io. Jupiter\'s gravity flung it on toward Saturn.',
    },
    {
      id: 'saturn', label: 'Saturn flyby', jd: events.saturn.jd, jumpJd: events.saturn.jd - LEAD_DAYS,
      text: 'Passed 124,000 km above Saturn\'s clouds on 12 November 1980, hours after a close look at the moon Titan. That detour bent its path up and out of the plane of the planets for good.',
    },
    {
      id: 'portrait', label: 'Family portrait', jd: utc(1990, 1, 14, 4, 48),
      text: 'On 14 February 1990, from 6 billion km, it turned its camera around for a last set of pictures: the planets as points of light, Earth a "pale blue dot". The cameras were then switched off for good.',
    },
    {
      id: 'interstellar', label: 'Interstellar space', jd: utc(2012, 7, 25),
      text: 'On 25 August 2012, at 121 times Earth\'s distance from the Sun, it crossed the edge of the Sun\'s bubble of charged particles: the first spacecraft in interstellar space.',
    },
  ];
  if (events.lightDay && events.lightDay < nowJd) {
    list.push({
      id: 'lightday', label: 'One light-day out', jd: events.lightDay,
      text: 'In November 2026 it became the first spacecraft a full light-day from Earth: a radio signal, travelling at the speed of light, now takes more than 24 hours to arrive.',
    });
  }
  list.push({
    id: 'today', label: 'Today', jd: nowJd,
    text: 'Still flying, still in contact, and the most distant thing people have made. It gains about 3.6 Earth–Sun distances every year.',
  });
  return list.map((m) => ({ jumpJd: m.jd, ...m }));
}
