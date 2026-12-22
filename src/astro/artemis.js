// Orion's flight on Artemis I, placed in the app's Earth–Moon system. Pure
// logic: where the spacecraft is and how it is shown, how fast the clock
// should run, and the milestones along the way.
import { createTrack } from './trajectory.js';
import { heliocentricPositions } from './ephemeris.js';
import { jdFromUTC as utc, nicestSpeed } from './time.js';
import { mapHeliocentric, mapNearEarth, moonOffsetFactor, smoothstep } from '../scale.js';
import { len, sub } from './vec3.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatThousands as thousands } from '../ui/format.js';

const ln = Math.log;
// Within the first distance of the Moon the flight is the real path round the
// app's Moon; beyond the second, the real path round Earth. The distant orbit
// round the Moon, out to 94,000 km, lies inside.
const MOON_BLEND_KM = [1e5, 1.8e5];
// In the viewable scale the Moon is drawn closer to Earth than it is, its
// distance shrunk by moonOffsetFactor. Round the Moon the flight is shown at its
// real distance within the first of these, and shrunk like the Moon's distance
// beyond the second, gently enough that it still grows all the way out.
const MOON_TRUE_KM = [2e3, 1e5];

const geoMoon = (planets) => [0, 1, 2].map((k) => planets.moon[k] - planets.earth[k]);

/**
 * Orion's path as createFlightPath's `carried`: the whole of it is drawn
 * along with Earth, whose neighbourhood it never leaves. Fixed round the Sun
 * it would be a line 66 million km long, strung out along Earth's orbit.
 */
export const ORION_PATH_CARRIED = { body: 'earth', weight: () => 1 };

/** Orion's flight, from its JPL tracks (see scripts/fetch-artemis.mjs). */
export function createArtemis(data) {
  const earthTrack = createTrack(data.tracks.earth);
  const moonTrack = createTrack(data.tracks.moon);
  const startJd = earthTrack.start, endJd = earthTrack.end;
  const clamp = (jd) => Math.min(endJd, Math.max(startJd, jd));

  /** Geocentric position, km, ecliptic J2000, in the app's Earth–Moon system. */
  function geoKm(jd, planets = heliocentricPositions(jd)) {
    const at = clamp(jd);
    const p = earthTrack.at(at);
    if (at < moonTrack.start || at > moonTrack.end) return p;
    const rel = moonTrack.at(at);
    const w = 1 - smoothstep(ln(MOON_BLEND_KM[0]), ln(MOON_BLEND_KM[1]), ln(len(rel)));
    if (w <= 0) return p;
    const moon = geoMoon(planets);
    return p.map((c, k) => c + w * (moon[k] + rel[k] - c));
  }

  /** A geocentric offset g as shown at scale t (0 viewable … 1 true), km. */
  function showGeo(g, t, planets) {
    const far = mapNearEarth(g, t);
    if (t >= 1) return far;
    const moon = geoMoon(planets);
    const rel = g.map((c, k) => c - moon[k]);
    const r = len(rel);
    const w = 1 - smoothstep(ln(MOON_BLEND_KM[0]), ln(MOON_BLEND_KM[1]), ln(r));
    if (w <= 0) return far;
    const f = moonOffsetFactor(t);
    const squeeze = f ** smoothstep(ln(MOON_TRUE_KM[0]), ln(MOON_TRUE_KM[1]), ln(r));
    return far.map((c, k) => c + w * (moon[k] * f + rel[k] * squeeze - c));
  }

  const positionKm = (jd, planets = heliocentricPositions(jd)) => geoKm(jd, planets).map((c, k) => c + planets.earth[k]);
  /** Position p (true, heliocentric km) as shown at scale t. */
  function display(p, t, planets) {
    const e = mapHeliocentric(planets.earth, t);
    return showGeo(sub(p, planets.earth), t, planets).map((c, k) => c + e[k]);
  }

  return {
    startJd,
    endJd,
    events: data.events,
    /** The bodies whose places the flight reads from `planets`. */
    bodyIds: ['earth', 'moon'],
    /** Every sampled time: the vertices of the drawn path. */
    times: [...new Set([...earthTrack.times, ...moonTrack.times])].sort((a, b) => a - b),
    geoKm,
    shownGeoKm: (jd, t, planets = heliocentricPositions(jd)) => showGeo(geoKm(jd, planets), t, planets),
    /** Heliocentric position, ecliptic km. */
    positionKm,
    display,
    /** Heliocentric position as shown at scale t, ecliptic km (what a flight path draws). */
    displayKm: (jd, t, planets = heliocentricPositions(jd)) => display(positionKm(jd, planets), t, planets),
    /** Speed relative to Earth, km/s. */
    speedKmS: (jd) => len(earthTrack.state(clamp(jd)).v),
    fromEarthKm: (jd, planets) => len(geoKm(jd, planets)),
    fromMoonKm(jd, planets = heliocentricPositions(jd)) {
      const moon = geoMoon(planets);
      return len(geoKm(jd, planets).map((c, k) => c - moon[k]));
    },
  };
}

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable:
 * slow past the Moon and near Earth, quicker round the distant orbit, half a
 * day a second across the empty stretches. `slowTo`, if given, caps it (near
 * a milestone).
 */
export function paceSpeed({ fromEarthKm, fromMoonKm, slowTo = Infinity }) {
  let limit = 43200;
  if (fromMoonKm < 5e3) limit = 300;
  else if (fromMoonKm < 2e4) limit = 1800;
  else if (fromMoonKm < 1.2e5) limit = 21600;
  if (fromEarthKm < 1.5e4) limit = Math.min(limit, 300);
  else if (fromEarthKm < 6e4) limit = Math.min(limit, 1800);
  return nicestSpeed(Math.min(limit, slowTo));
}

export const LAUNCH_JD = utc(2022, 10, 16, 6, 47, 44);
const DRO_IN_JD = utc(2022, 10, 25, 21, 52);
const DRO_OUT_JD = utc(2022, 11, 1, 21, 53);

/**
 * Artemis I's milestones in order. `jd` is the moment itself, `jumpJd` where
 * the clock lands when you pick it, and `slow` how long either side of it
 * (days) Auto pace slows to what speed.
 */
export function milestones(events) {
  const [out, back] = events.flybys;
  const up = (f) => thousands(f.distanceKm - 1737.4);
  return [
    {
      id: 'launch', label: 'Launch and on to the Moon', jd: events.start, jumpJd: events.start,
      text: `The Space Launch System, the most powerful rocket yet flown, lifted off from Kennedy Space Center at 06:47 UTC on 16 November 2022 with an Orion capsule and no crew: three mannequins rode in the seats. An hour and a half later the upper stage fired for 18 minutes to send Orion toward the Moon, then let it go. The path starts here, ${Math.round((events.start - LAUNCH_JD) * 24)} hours after lift-off.`,
    },
    {
      id: 'flyby', label: 'Past the Moon', jd: out.jd, jumpJd: out.jd - 0.08,
      text: `On 21 November, five days out, Orion swung ${up(out)} km above the far side of the Moon, out of touch with Earth for half an hour, and fired its engine to bend its path toward a wide orbit round the Moon.`,
    },
    {
      id: 'dro', label: 'Into a distant orbit', jd: DRO_IN_JD, jumpJd: DRO_IN_JD - 0.03, slow: [0.03, 600],
      text: 'On 25 November a 90-second burn put it in a distant retrograde orbit: so far out, up to 94,000 km from the Moon, that Earth\'s pull matters as much as the Moon\'s, and so steady that it takes little fuel to stay in. Orion goes round it against the Moon\'s own motion.',
    },
    {
      id: 'farthest', label: 'Farthest from Earth', jd: events.farthest.jd, jumpJd: events.farthest.jd - 0.1, slow: [0.05, 3600],
      text: `On 28 November it reached ${thousands(events.farthest.distanceKm - BODY_BY_ID.earth.equatorialRadiusKm)} km from Earth, farther than any spacecraft built to carry people had gone, beating Apollo 13's record of 1970.`,
    },
    {
      id: 'leaveDro', label: 'Leaving the orbit', jd: DRO_OUT_JD, jumpJd: DRO_OUT_JD - 0.03, slow: [0.03, 600],
      text: 'After half a lap of the distant orbit, a burn on 1 December set it on the way back toward the Moon.',
    },
    {
      id: 'returnFlyby', label: 'Past the Moon again', jd: back.jd, jumpJd: back.jd - 0.08,
      text: `On 5 December it passed ${up(back)} km above the Moon once more and fired its engine for three and a half minutes, the longest burn of the mission, to head home.`,
    },
    {
      id: 'splashdown', label: 'Home', jd: events.end, jumpJd: events.end - 0.05, slow: [0.05, 300],
      text: `On 11 December it hit the top of the atmosphere at ${events.endSpeedKmS.toFixed(1)} km/s, skipped off it once to shed speed, and splashed down under parachutes off Baja California at 17:40 UTC, after 25 and a half days and 2.25 million km. Its heat shield had met 2,800 °C. The path ends a minute before that, 220 km up.`,
    },
  ];
}
