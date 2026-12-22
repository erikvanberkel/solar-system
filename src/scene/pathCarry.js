// Where the points of a flight's path are drawn while the planets it passes
// move on. Pure logic (no three.js), used by createFlightPath.
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { mapHeliocentric, smoothstep } from '../scale.js';

// A point goes along with a planet only while it is recent: fully up to the
// first of these ages (days), not at all past the second. An orbiter stays
// near its planet for years, and the way in of years ago is not dragged along.
const RECENT_DAYS = [300, 600];

/**
 * A flight's path is worked out fixed round the Sun: each point with the
 * planets where they were at that point's time. Drawn like that, the stretch
 * near a planet is not where the planet is now: five hours after launch the
 * start of the path is half a million km behind Earth, and the bend of a flyby
 * hangs in empty space until the planet gets there. So a point near a planet
 * is drawn moved along with that planet, by how far the planet has been shown
 * to move since the point's time, while the spacecraft is near the planet
 * itself: by the point's share (`flight.carriedBy`, 0 to 1 for each planet)
 * times the spacecraft's share now. Only within one visit to the planet: the
 * path of an earlier pass stays where it was, and so does a stretch of long
 * ago (RECENT_DAYS). With the spacecraft away from every planet the whole
 * path is fixed round the Sun; the spacecraft's own point never moves.
 * `loops`, if given, is { body, weight(jd) }: a share (0 to 1) by which the
 * path goes along with that body whatever the time (an orbiter's loops, drawn
 * round the planet before the spacecraft gets there).
 * All places are scene-frame km as shown at a scale t (0 viewable … 1 true).
 */
export function createPathCarry(flight, loops = null) {
  const nearNow = new Map(); // body → the spacecraft's { weight, visit } now
  const shownNow = new Map(); // body → where it is shown now, once asked for
  let planetsNow = null, tNow = 1, jdNow = 0;

  const shownBody = (planets, body, t) => eclToScene(mapHeliocentric(planets[body], t));
  function bodyNow(body) {
    if (!shownNow.has(body)) shownNow.set(body, shownBody(planetsNow, body, tNow));
    return shownNow.get(body);
  }

  return {
    /**
     * What there is to know about the path at time jd that does not change with
     * the scale, for `shown`: the costly part, worth keeping when the scale changes.
     */
    track(jd, planets = heliocentricPositions(jd)) {
      const truePos = flight.positionKm(jd, planets);
      return {
        jd,
        truePos,
        planets: Object.fromEntries(flight.bodyIds.map((id) => [id, planets[id]])),
        near: flight.carriedBy ? flight.carriedBy(jd, planets, truePos) : [],
        always: loops ? loops.weight(jd) : 0,
      };
    },
    /**
     * A point of the path (from `track`) at scale t, the planets being where they were at its time:
     * - jd: its time;
     * - km: where it is shown, fixed round the Sun;
     * - carry: what it goes along with, as [{ body, visit, near, always, then }]
     *   (its share while the spacecraft is near the body on the same visit,
     *   its share whatever the time, and where the body was shown), or null;
     * - rel: its place relative to what carries it, the spacecraft being
     *   there too: the shape the path has when seen from close by, on which
     *   its turns are measured.
     */
    shown({ jd, truePos, planets, near, always }, t) {
      const km = eclToScene(flight.display(truePos, t, planets));
      if (near.length === 0 && always <= 0) return { jd, km, rel: km, carry: null };
      const carry = near.map((n) => ({ body: n.body, visit: n.visit, near: n.weight, always: 0, then: shownBody(planets, n.body, t) }));
      if (always > 0) {
        let own = carry.find((c) => c.body === loops.body);
        if (!own) carry.push((own = { body: loops.body, visit: undefined, near: 0, always: 0, then: shownBody(planets, loops.body, t) }));
        own.always = always;
      }
      const rel = [...km];
      for (const c of carry) {
        const share = 1 - (1 - c.always) * (1 - c.near);
        for (let k = 0; k < 3; k++) rel[k] -= share * c.then[k];
      }
      return { jd, km, rel, carry };
    },
    /** The path at time jd as shown at scale t (see `shown`), worked out from scratch. */
    point(jd, t, planets) {
      return this.shown(this.track(jd, planets), t);
    },
    /** Sets the time the path is drawn for, at scale t. */
    drawAt(jd, t, planets = heliocentricPositions(jd)) {
      planetsNow = planets;
      tNow = t;
      jdNow = jd;
      shownNow.clear();
      nearNow.clear();
      if (flight.carriedBy) for (const n of flight.carriedBy(jd, planets)) nearNow.set(n.body, n);
    },
    /** Where a point (see `point`) is drawn at that time: written to `out` and returned. */
    place(point, out) {
      out[0] = point.km[0];
      out[1] = point.km[1];
      out[2] = point.km[2];
      if (point.carry) {
        const recent = 1 - smoothstep(RECENT_DAYS[0], RECENT_DAYS[1], Math.abs(jdNow - point.jd));
        for (const c of point.carry) {
          const now = nearNow.get(c.body);
          const near = now && now.visit === c.visit ? c.near * now.weight * recent : 0;
          const share = 1 - (1 - c.always) * (1 - near);
          if (share <= 0) continue;
          const at = bodyNow(c.body);
          for (let k = 0; k < 3; k++) out[k] += share * (at[k] - c.then[k]);
        }
      }
      return out;
    },
  };
}
