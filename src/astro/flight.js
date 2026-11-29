// A spacecraft's flight through the app's solar system, from tracks published
// by JPL: one around the Sun for the whole flight and one around a planet for
// each close pass. Pure logic, shared by the Voyager and Parker scenarios.
import { createTrack } from './trajectory.js';
import { heliocentricPositions } from './ephemeris.js';
import { mapNearPlanets, smoothstep } from '../scale.js';

const len = (v) => Math.hypot(v[0], v[1], v[2]);

/**
 * data: { tracks: { sun, [track]: … } }, rows as for createTrack.
 * encounters: the close passes, each { body, track, radiusKm, blendKm, clearRadii }.
 * Within blendKm[0] of the planet the path is the real path relative to that
 * planet, hung on the app's planet (which sits up to a million km from where
 * the real one was); beyond blendKm[1] it is the real path around the Sun.
 * clearRadii: how far from the planet's centre, in planet radii, the viewable
 * scale shows a pass (see mapNearPlanets). A track that starts at launch also
 * covers the wait on the ground before it.
 * orbitMu: given, the flight carries on round its last orbit after the data
 * ends instead of coasting in a straight line (see createTrack).
 */
export function createFlight(data, encounters, { orbitMu } = {}) {
  const sun = createTrack(data.tracks.sun, { orbitMu });
  const launchJd = sun.start;
  const near = encounters.map((e) => ({ ...e, path: createTrack(data.tracks[e.track]) }));
  const bodies = [...new Map(encounters.map((e) => [e.body, e])).values()];
  const times = [...new Set([sun, ...near.map((e) => e.path)].flatMap((t) => t.times))].sort((a, b) => a - b);

  /** Heliocentric position, km, ecliptic J2000, in the app's solar system. */
  function positionKm(jd, planets = heliocentricPositions(jd)) {
    const p = sun.at(jd);
    for (const e of near) {
      if (jd > e.path.end || (jd < e.path.start && e.path.start > launchJd)) continue;
      const rel = e.path.at(jd);
      const w = 1 - smoothstep(Math.log(e.blendKm[0]), Math.log(e.blendKm[1]), Math.log(len(rel)));
      if (w <= 0) continue;
      const planet = planets[e.body];
      for (let k = 0; k < 3; k++) p[k] += w * (planet[k] + rel[k] - p[k]);
    }
    return p;
  }

  const anchors = (planets) => bodies.map((e) => ({ posKm: planets[e.body], radiusKm: e.radiusKm, clearRadii: e.clearRadii }));

  return {
    launchJd,
    /** Last sampled time; later positions are extrapolated. */
    endJd: sun.end,
    /** Every sampled time, dense near the planets: the vertices of the drawn path. */
    times,
    positionKm,
    /** The planets to hold clear of when mapping a position for display (see mapNearPlanets). */
    anchors,
    /** Position as shown at scale t (0 viewable … 1 true), heliocentric ecliptic km. */
    displayKm(jd, t, planets = heliocentricPositions(jd)) {
      return mapNearPlanets(positionKm(jd, planets), t, anchors(planets));
    },
    /** Position (km) and velocity (km/s) around the Sun, as JPL has them (not hung on the app's planets). */
    heliocentricState(jd) {
      return sun.state(Math.max(jd, launchJd + 1e-6));
    },
    /** Speed relative to the Sun, km/s. */
    speedKmS(jd) {
      return len(sun.state(Math.max(jd, launchJd + 1e-6)).v);
    },
    /** The encounter planet the spacecraft is closest to, and how far (true km). */
    nearest(jd, planets = heliocentricPositions(jd)) {
      const p = positionKm(jd, planets);
      let best = null;
      for (const { body } of bodies) {
        const q = planets[body];
        const distanceKm = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (!best || distanceKm < best.distanceKm) best = { id: body, distanceKm };
      }
      return best;
    },
  };
}

/** The latest milestone reached at time jd (a flyby counts from its lead-in), or null before launch. */
export function currentMilestone(list, jd) {
  let current = null;
  for (const m of list) if (m.jumpJd <= jd) current = m;
  return current;
}
