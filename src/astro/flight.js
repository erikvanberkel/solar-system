// A spacecraft's flight through the app's solar system, from tracks published
// by JPL: one around the Sun for the whole flight and one around a planet for
// each close pass. Pure logic, shared by the Voyager, Parker, Cassini, New
// Horizons and Juno scenarios.
import { createTrack, angularRate } from './trajectory.js';
import { heliocentricPositions } from './ephemeris.js';
import { mapNearPlanets, smoothstep } from '../scale.js';
import { len } from './vec3.js';

/** Leaving Earth: the encounter (see createFlight) every flight that starts from Earth begins with. */
export const EARTH_DEPARTURE = { radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] };

/**
 * data: { tracks: { sun, [track]: … } }, rows as for createTrack.
 * encounters: the close passes, each { body, track, radiusKm, blendKm, clearRadii }.
 * Within blendKm[0] of the planet the path is the real path relative to that
 * planet, hung on the app's planet (which sits up to a million km from where
 * the real one was); beyond blendKm[1] it is the real path around the Sun, or
 * around a planet whose encounter comes earlier in the list (a moon's flyby
 * refines the path around its planet). A track that starts at launch also
 * covers the wait on the ground before it.
 * How the viewable scale shows a pass: a planet gives clearRadii, how far from
 * its centre in planet radii (see mapNearPlanets), or shownKm, its own mapping
 * (Saturn's system). A moon gives instead shownAt(planets, t), where it is
 * shown, and holdKm: within holdKm[1] of it the shown path leans toward its
 * true offset from the moon, fully so within holdKm[0], so a close flyby is
 * shown at its real distance even where the moon's surroundings are squeezed.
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

  const anchors = (planets) => bodies
    .filter((e) => e.clearRadii || e.shownKm)
    .map((e) => ({ posKm: planets[e.body], radiusKm: e.radiusKm, clearRadii: e.clearRadii, shownKm: e.shownKm }));
  const moons = bodies.filter((e) => e.holdKm);

  /** Position p (true, heliocentric km) as shown at scale t. */
  function display(p, t, planets) {
    const shown = mapNearPlanets(p, t, anchors(planets));
    for (const m of moons) {
      const moon = planets[m.body];
      const rel = [p[0] - moon[0], p[1] - moon[1], p[2] - moon[2]];
      const w = 1 - smoothstep(Math.log(m.holdKm[0]), Math.log(m.holdKm[1]), Math.log(len(rel)));
      if (w <= 0 || t >= 1) continue;
      const at = m.shownAt(planets, t);
      for (let k = 0; k < 3; k++) shown[k] += w * (at[k] + rel[k] - shown[k]);
    }
    return shown;
  }

  return {
    launchJd,
    /** Last sampled time; later positions are extrapolated. */
    endJd: sun.end,
    /** Every sampled time, dense near the planets: the vertices of the drawn path. */
    times,
    /** The bodies whose places the flight reads from `planets`: positions need only these. */
    bodyIds: bodies.map((e) => e.body),
    positionKm,
    /** The planets to hold clear of when mapping a position for display (see mapNearPlanets). */
    anchors,
    /** A position (true heliocentric km) as shown at scale t, given where the planets are. */
    display,
    /** Position as shown at scale t (0 viewable … 1 true), heliocentric ecliptic km. */
    displayKm(jd, t, planets = heliocentricPositions(jd)) {
      return display(positionKm(jd, planets), t, planets);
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

/** The tracks' names are the body's, numbered when there are several (venus1, titan17). */
const bodyOf = (track) => track.replace(/\d+$/, '');

/**
 * The encounters (see createFlight) for every track but the Sun's, each set
 * up as `encounterAt[body]` says, in the order of `order`: a planet before
 * its moons, whose flybys refine the path around it.
 */
export function encountersFrom(tracks, encounterAt, order) {
  return Object.keys(tracks)
    .filter((name) => name !== 'sun')
    .map((track) => ({ body: bodyOf(track), track, ...encounterAt[bodyOf(track)] }))
    .sort((a, b) => order.indexOf(a.body) - order.indexOf(b.body));
}

/**
 * An orbiter's track around its planet (rows as for createTrack), read within
 * the span it covers: position and velocity relative to the planet, speed,
 * how fast it sweeps round the planet (radians per second), and whether a
 * time is past the track's start.
 */
export function createOrbitAround(rows) {
  const track = createTrack(rows);
  const state = (jd) => track.state(Math.min(Math.max(jd, track.start + 1e-6), track.end - 1e-6));
  return {
    state,
    speedKmS: (jd) => len(state(jd).v),
    angularRate: (jd) => angularRate(state(jd)),
    reached: (jd) => jd > track.start,
  };
}

/** How far (days) the nearest of the moments `jds` is from jd. */
export const nearestDays = (jds, jd) => jds.reduce((best, x) => Math.min(best, Math.abs(x - jd)), Infinity);

/** fn(object), worked out once for each object and kept while the object lives. */
export function keptFor(fn) {
  const kept = new WeakMap();
  return (object) => {
    if (!kept.has(object)) kept.set(object, fn(object));
    return kept.get(object);
  };
}

/** The latest milestone reached at time jd (a flyby counts from its lead-in), or null before launch. */
export function currentMilestone(list, jd) {
  let current = null;
  for (const m of list) if (m.jumpJd <= jd) current = m;
  return current;
}

// The clock eases toward a slow stretch so it cannot step over it in one
// frame: this many seconds on screen from anywhere to it, at the most.
const EASE_S = 0.1;

/** A speed cap of `speed` within `days` of a moment, easing off outside: `fromDays` is how far from it the clock is. */
export const easedCap = (fromDays, days, speed) => Math.max(speed, ((Math.abs(fromDays) - days) * 86400) / EASE_S);

/**
 * The speed cap at time jd from a list of milestones, each slowing the clock
 * to `slow[1]` within `slow[0]` days of its `jd`, easing off away from them.
 */
export function milestoneSlow(list, jd) {
  let cap = Infinity;
  for (const m of list) if (m.slow) cap = Math.min(cap, easedCap(jd - m.jd, ...m.slow));
  return cap;
}
