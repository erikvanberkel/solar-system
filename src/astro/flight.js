// A spacecraft's flight through the app's solar system, from tracks published
// by JPL: one around the Sun for the whole flight and one around a planet or
// moon for each close pass. Pure logic, shared by the Voyager, Parker, Cassini,
// New Horizons, Juno and MESSENGER scenarios.
import { createTrack, angularRate } from './trajectory.js';
import { heliocentricPositions } from './ephemeris.js';
import { bodyOrientation } from './rotation.js';
import { nicestSpeed, MONTH_S } from './time.js';
import { mapNearPlanets, mapMoon, smoothstep } from '../scale.js';
import { BODY_BY_ID, planetOf } from '../data/bodies.js';
import { dot, len, sub } from './vec3.js';

/** Leaving Earth: the encounter (see createFlight) every flight that starts from Earth begins with. */
export const EARTH_DEPARTURE = { blendKm: [1e6, 8e6], clearRadii: [1.3, 3] };

/** A track has the name of the body it goes round, numbered when there are several (venus1, titan17). */
const bodyOf = (track) => track.replace(/\d+$/, '');

/** Where a moon is shown at scale t, in its planet's system as the app draws it (see mapMoon). */
function shownMoon(id) {
  const planet = planetOf(BODY_BY_ID[id]);
  return (planets, t) => mapMoon(planet, planets[planet], sub(planets[id], planets[planet]), t);
}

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

/**
 * data: { tracks: { sun, [track]: … } }, rows as for createTrack: one around
 * the Sun for the whole flight, and one around a body for each close pass of
 * it, named after the body.
 * encounterAt: how the flight is hung on each of those bodies, as
 * { [body]: { blendKm, clearRadii } }, a planet before its moons.
 * Within blendKm[0] of the planet the path is the real path relative to that
 * planet, hung on the app's planet (which sits up to a million km from where
 * the real one was); beyond blendKm[1] it is the real path around the Sun, or
 * around a planet that comes earlier in encounterAt (a moon's flyby refines
 * the path around its planet). A track that starts at launch also covers the
 * wait on the ground before it.
 * How the viewable scale shows a pass: a planet gives clearRadii, how far from
 * its centre in planet radii (see mapNearPlanets), or shownKm, its own mapping
 * (Saturn's system). A moon gives instead { blendKm, holdKm }: within
 * holdKm[1] of it the shown path leans toward its true offset from the moon
 * as the app shows it, fully so within holdKm[0], so a close flyby is shown
 * at its real distance even where the moon's surroundings are squeezed.
 * A body the spacecraft went into orbit round may give arcMu, its GM
 * (km³/s²): its tracks then follow the orbit between their samples and need
 * only a sample or two a turn (see createTrack).
 * orbitMu: given, the flight carries on round its last orbit after the data
 * ends instead of coasting in a straight line (see createTrack).
 */
export function createFlight(data, encounterAt, { orbitMu } = {}) {
  const sun = createTrack(data.tracks.sun, { orbitMu });
  const launchJd = sun.start;
  const order = Object.keys(encounterAt);
  const near = Object.keys(data.tracks)
    .filter((track) => track !== 'sun')
    .map((track) => {
      const at = encounterAt[bodyOf(track)];
      return { track, body: bodyOf(track), ...at, path: createTrack(data.tracks[track], { arcMu: at.arcMu }) };
    })
    .sort((a, b) => order.indexOf(a.body) - order.indexOf(b.body));
  const bodies = [...new Map(near.map((e) => [e.body, e])).values()];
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

  // The planets it passes (its moons are hung on their planets).
  const planetsPassed = bodies.filter((e) => e.clearRadii || e.shownKm);
  const anchors = (planets) => planetsPassed
    .map((e) => ({ posKm: planets[e.body], radiusKm: BODY_BY_ID[e.body].equatorialRadiusKm, clearRadii: e.clearRadii, shownKm: e.shownKm }));
  const moons = bodies.filter((e) => e.holdKm).map((e) => ({ ...e, shownAt: shownMoon(e.body) }));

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

  /** The track round `body` nearest in time to jd: which of the flight's visits to it this is. */
  function visitOf(body, jd) {
    let best = null, bestDays = Infinity;
    for (const e of near) {
      if (e.body !== body) continue;
      const days = Math.max(0, e.path.start - jd, jd - e.path.end);
      if (days < bestDays) [best, bestDays] = [e.track, days];
    }
    return best;
  }

  /**
   * The planets the path at time jd goes along with when it is drawn (see
   * createPathCarry), as [{ body, weight, visit }]: fully (weight 1) within
   * blendKm[0] of a planet it passes, not at all beyond blendKm[1]. `visit`
   * names the pass this is (the track round the planet, as in the data): a
   * flight that comes by the same planet twice makes two visits. `p` is where
   * the flight is then, if that is known already.
   */
  function carriedBy(jd, planets = heliocentricPositions(jd), p = positionKm(jd, planets)) {
    const out = [];
    for (const e of planetsPassed) {
      const weight = 1 - smoothstep(Math.log(e.blendKm[0]), Math.log(e.blendKm[1]), Math.log(len(sub(p, planets[e.body]))));
      if (weight > 0) out.push({ body: e.body, weight, visit: visitOf(e.body, jd) });
    }
    return out;
  }

  return {
    launchJd,
    /** Last sampled time; later positions are extrapolated. */
    endJd: sun.end,
    /** Every sampled time, dense near the planets: the vertices of the drawn path. */
    times,
    /** The bodies whose places the flight reads from `planets`: positions need only these. */
    bodyIds: [...new Set(bodies.flatMap((e) => (e.holdKm ? [planetOf(BODY_BY_ID[e.body]), e.body] : [e.body])))],
    positionKm,
    carriedBy,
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
    /** Height above a body's surface (a giant planet's cloud tops), km, the body flattened as the app draws it. */
    aboveKm(id, jd, planets = heliocentricPositions(jd)) {
      return heightAbove(id, sub(positionKm(jd, planets), planets[id]), jd);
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

/**
 * An orbiter's track around its planet (rows and arcMu as for createTrack),
 * read within the span it covers: its speed relative to the planet (km/s), how
 * fast it sweeps round the planet (radians per second), and whether a time is
 * past the track's start.
 */
function createOrbitAround(rows, arcMu) {
  const track = createTrack(rows, { arcMu });
  const state = (jd) => track.state(Math.min(Math.max(jd, track.start + 1e-6), track.end - 1e-6));
  return {
    speedKmS: (jd) => len(state(jd).v),
    angularRate: (jd) => angularRate(state(jd)),
    reached: (jd) => jd > track.start,
  };
}

/**
 * The flight of a spacecraft that went into orbit round `planet` and made
 * close flybys of its `moons` (none, at Mercury): a flight (see createFlight) whose data also
 * has events: { arrival: { jd }, end, [moon]: [{ jd }, …] }.
 */
export function createOrbiter(data, encounterAt, { planet, moons }) {
  const { events } = data;
  const moonFlybys = moons.flatMap((moon) => events[moon].map((f) => f.jd));
  return {
    ...createFlight(data, encounterAt),
    events,
    arrivalJd: events.arrival.jd,
    endJd: events.end,
    /**
     * Its flight round the planet (see createOrbitAround). The track round the
     * planet starts well before arrival (half a year for Cassini and Juno, a
     * month for MESSENGER): from there (`orbit.reached`) the clock paces by
     * the sweep round the planet (see orbiterPace).
     */
    orbit: createOrbitAround(data.tracks[planet], encounterAt[planet].arcMu),
    /** How far (days) the nearest close flyby of a moon is from jd. */
    moonFlybyDays: (jd) => moonFlybys.reduce((best, x) => Math.min(best, Math.abs(x - jd)), Infinity),
  };
}

/** fn(object), worked out once for each object and kept while the object lives. */
export function keptFor(fn) {
  const kept = new WeakMap();
  return (object) => {
    if (!kept.has(object)) kept.set(object, fn(object));
    return kept.get(object);
  };
}

/**
 * An orbiter's nextStop(events, jd): the first of its stops (`stops(events)`,
 * in order, each { body, jd }) not yet passed and before the flight's end, or
 * null. A stop stays the next one for `lingerDays` after it is passed.
 */
export function orbiterNextStop(stops, lingerDays) {
  const stopsOf = keptFor(stops);
  return (events, jd) => stopsOf(events).find((s) => s.jd + lingerDays > jd && s.jd < events.end) ?? null;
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
const easedCap = (fromDays, days, speed) => Math.max(speed, ((Math.abs(fromDays) - days) * 86400) / EASE_S);

/**
 * An orbiter's Auto pace: a function giving the clock speed (simulated seconds
 * per second) that makes its flight watchable. On the way out: slow through
 * each flyby (ten minutes a second, an hour and six hours within the three
 * distances `nearKm` of a body it passes), a month a second in between. In
 * orbit (`orbiting`, see createOrbiter) the clock runs to keep the sweep round
 * the planet steady on screen, a radian of it (`angularRate`) taking at most
 * `secondsPerRadian`, so a loop takes much the same time on screen however
 * long it really takes (and no faster than `orbitSpeed`, for orbits of hours:
 * at a week a second one frame would step over most of a turn), and slows to
 * `flybySpeed` for each close pass of a moon (`moonFlybyDays`, how far in
 * time the nearest is). `nearest` is the closest body the flight
 * passes ({ id, distanceKm }); `slowTo`, if given, caps the speed (near a
 * milestone).
 */
export function orbiterPace({ secondsPerRadian, flybySpeed, nearKm = [3e4, 4e5, 2e6], orbitSpeed = MONTH_S }) {
  return ({ nearest, orbiting = false, angularRate: rate = 0, moonFlybyDays = Infinity, slowTo = Infinity }) => {
    const { distanceKm } = nearest;
    let limit = MONTH_S;
    if (orbiting) limit = Math.min(orbitSpeed, 1 / (secondsPerRadian * rate), easedCap(moonFlybyDays, 0, flybySpeed));
    else if (distanceKm < nearKm[0]) limit = 600;
    else if (distanceKm < nearKm[1]) limit = 3600;
    else if (distanceKm < nearKm[2]) limit = 21600;
    return nicestSpeed(Math.min(limit, slowTo));
  };
}

/**
 * The speed cap at time jd from a list of milestones, each slowing the clock
 * to `slow[1]` within `slow[0]` days of its `jd`, easing off away from them.
 */
export function milestoneSlow(list, jd) {
  let cap = Infinity;
  for (const m of list) if (m.slow) cap = Math.min(cap, easedCap(jd - m.jd, ...m.slow));
  return cap;
}
