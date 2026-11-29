// Voyager 1's flight, placed in the app's solar system. Pure logic: where the
// spacecraft is at a given time, how fast the clock should run to make the
// flight watchable, and the milestones along the way.
import { createTrack } from './trajectory.js';
import { heliocentricPositions, AU_KM } from './ephemeris.js';
import { jdFromDate } from './time.js';
import { mapNearPlanets, smoothstep } from '../scale.js';

/**
 * The planets Voyager came close to. Within blendKm[0] of one, the path is
 * the real path relative to that planet, hung on the app's planet (which sits
 * up to a million km from where the real one was); beyond blendKm[1] it is
 * the real path around the Sun. clearRadii: how far from the planet's centre,
 * in planet radii, the viewable scale shows a pass (see mapNearPlanets);
 * Saturn's keeps the path outside the rings, which end at 2.33 radii.
 */
export const ENCOUNTERS = [
  { id: 'earth', radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] },
  { id: 'jupiter', radiusKm: 71492, blendKm: [3e6, 3e7], clearRadii: [1.3, 3] },
  { id: 'saturn', radiusKm: 60268, blendKm: [3e6, 3e7], clearRadii: [2.2, 3.6] },
];

const len = (v) => Math.hypot(v[0], v[1], v[2]);

export function createVoyager(data) {
  const sun = createTrack(data.tracks.sun);
  const near = ENCOUNTERS.map((e) => ({ ...e, track: createTrack(data.tracks[e.id]) }));
  const launchJd = sun.start;
  const times = [...new Set([sun, ...near.map((e) => e.track)].flatMap((t) => t.times))].sort((a, b) => a - b);

  /** Heliocentric position, km, ecliptic J2000, in the app's solar system. */
  function positionKm(jd, planets = heliocentricPositions(jd)) {
    const p = sun.at(jd);
    for (const e of near) {
      // Earth's track also covers the wait before launch; the others only their weeks.
      if (jd > e.track.end || (jd < e.track.start && e.id !== 'earth')) continue;
      const rel = e.track.at(jd);
      const w = 1 - smoothstep(Math.log(e.blendKm[0]), Math.log(e.blendKm[1]), Math.log(len(rel)));
      if (w <= 0) continue;
      const planet = planets[e.id];
      for (let k = 0; k < 3; k++) p[k] += w * (planet[k] + rel[k] - p[k]);
    }
    return p;
  }

  const anchors = (planets) => ENCOUNTERS.map((e) => ({ posKm: planets[e.id], radiusKm: e.radiusKm, clearRadii: e.clearRadii }));

  return {
    launchJd,
    /** Last sampled time; later positions are a straight-line coast. */
    endJd: sun.end,
    events: data.events,
    /** Every sampled time, dense near the planets: the vertices of the drawn path. */
    times,
    positionKm,
    /** The planets to hold clear of when mapping a position for display (see mapNearPlanets). */
    anchors,
    /** Position as shown at scale t (0 viewable … 1 true), heliocentric ecliptic km. */
    displayKm(jd, t, planets = heliocentricPositions(jd)) {
      return mapNearPlanets(positionKm(jd, planets), t, anchors(planets));
    },
    /** Speed relative to the Sun, km/s. */
    speedKmS(jd) {
      return len(sun.state(Math.max(jd, launchJd + 1e-6)).v);
    },
    /** The encounter planet Voyager is closest to, and how far (true km). */
    nearest(jd, planets = heliocentricPositions(jd)) {
      const p = positionKm(jd, planets);
      let best = null;
      for (const e of ENCOUNTERS) {
        const q = planets[e.id];
        const distanceKm = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (!best || distanceKm < best.distanceKm) best = { id: e.id, distanceKm };
      }
      return best;
    },
  };
}

const YEAR_S = 31557600;

/**
 * Clock speed (simulated seconds per second, from the speed ladder) that makes
 * the flight watchable: slow through a flyby, fast across the empty stretches.
 */
export function paceSpeed({ nearestKm, sunDistanceKm }) {
  if (nearestKm < 1.5e6) return 3600;
  if (nearestKm < 1.2e7) return 21600;
  if (nearestKm < 4e7) return 86400;
  if (sunDistanceKm < 12 * AU_KM) return 604800;
  return YEAR_S;
}

const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const LEAD_DAYS = 1.5; // a flyby milestone starts this long before the closest approach

/** The flight's milestones in order. `jd` is the moment itself, `jumpJd` where the clock lands when you pick it. */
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

/** The latest milestone reached at time jd (a flyby counts from its lead-in), or null before launch. */
export function currentMilestone(list, jd) {
  let current = null;
  for (const m of list) if (m.jumpJd <= jd) current = m;
  return current;
}
