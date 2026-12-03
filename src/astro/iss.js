// The International Space Station's orbit, from one element set: where it is,
// how high and how fast, what it is over, and when it passes into and out of
// Earth's shadow. Pure logic.
import { orbit, equatorOfDateInScene } from './satellites.js';
import { earthFixedBasis } from './earthFixed.js';
import { heliocentricPositions } from './ephemeris.js';
import { eclToScene } from './frames.js';
import { BODY_BY_ID } from '../data/bodies.js';

const DEG = Math.PI / 180;
const { equatorialRadiusKm: RE, polarRadiusKm: RP } = BODY_BY_ID.earth;
const E2 = 1 - (RP * RP) / (RE * RE); // the ellipsoid's eccentricity squared
// Drag lowers the station and speeds it up until it is boosted again, about
// once a month; the element set's rate is followed this far either side of it.
const DRAG_DAYS = 30;
// How far either side of the edge of Earth's shadow the light fades: the Sun's
// disc setting behind the horizon, reddened by the air, takes some seconds.
const FADE_KM = 30;
const SCENE_AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (v) => Math.hypot(v[0], v[1], v[2]);

/**
 * The station's orbit from its element set ({ epochJd, incDeg, raanDeg,
 * argLatDeg, revPerDay, revPerDay2 }, as parseTle gives it): a circle whose
 * plane turns and whose phase runs on at the rates of Earth's oblateness
 * (see createConstellation), sped up by drag. Within a day of the element set
 * it stays within tens of km of the full SGP4 model; weeks away, the real
 * station has been boosted and the position is only indicative.
 */
export function createIss({ epochJd, incDeg, raanDeg, argLatDeg, revPerDay, revPerDay2 = 0 }) {
  const { a: a0, raanRate, argLatRate } = orbit(incDeg, revPerDay);
  const frame = equatorOfDateInScene(epochJd);
  const cosI = Math.cos(incDeg * DEG), sinI = Math.sin(incDeg * DEG);

  /** Days of drag at jd, and the revolutions per day it has reached. */
  function drag(jd) {
    const dt = jd - epochJd;
    const d = Math.max(-DRAG_DAYS, Math.min(DRAG_DAYS, dt));
    return { dt, d, revPerDay: revPerDay + revPerDay2 * d };
  }

  /** Geocentric position, km, scene frame. */
  function positionKm(jd) {
    const { dt, d, revPerDay: n } = drag(jd);
    const node = (raanDeg + raanRate * dt) * DEG;
    // Phase gained from drag: half the rate × time², then on at the rate reached.
    const u = (argLatDeg + argLatRate * dt + 360 * revPerDay2 * (d * d / 2 + d * (dt - d))) * DEG;
    const a = a0 * (revPerDay / n) ** (2 / 3);
    const cu = Math.cos(u), su = Math.sin(u), cn = Math.cos(node), sn = Math.sin(node);
    const e = [a * (cu * cn - su * cosI * sn), a * (cu * sn + su * cosI * cn), a * su * sinI];
    return [0, 1, 2].map((k) => e[0] * frame.x[k] + e[1] * frame.y[k] + e[2] * frame.z[k]);
  }

  /** Unit vector from Earth toward the Sun at jd, scene frame. */
  function sunDir(jd) {
    const s = eclToScene(heliocentricPositions(jd).earth.map((c) => -c));
    const l = len(s);
    return s.map((c) => c / l);
  }

  /** Whether the station is in Earth's shadow (a cylinder behind Earth; the penumbra lasts seconds). */
  function shaded(p, sun) {
    const along = dot(p, sun);
    return along < 0 && dot(p, p) - along * along < RE * RE;
  }

  /** Latitude (geodetic), longitude and height above the ellipsoid of a geocentric scene-frame position. */
  function geodetic(p, jd) {
    const b = earthFixedBasis(jd, SCENE_AXES);
    const m = dot(p, b.meridian), e = dot(p, b.east), z = dot(p, b.pole);
    const rho = Math.hypot(m, e);
    let lat = Math.atan2(z, rho * (1 - E2));
    let n = RE;
    for (let k = 0; k < 4; k++) {
      n = RE / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
      lat = Math.atan2(z + E2 * n * Math.sin(lat), rho);
    }
    return { latDeg: lat / DEG, lonDeg: Math.atan2(e, m) / DEG, heightKm: rho / Math.cos(lat) - n };
  }

  return {
    epochJd,
    periodMinutes: 1440 / revPerDay,
    positionKm,
    sunDir,
    /** Speed, km/s (relative to Earth's centre, not its turning surface). */
    speedKmS(jd) {
      const { d, revPerDay: n } = drag(jd);
      const a = a0 * (revPerDay / n) ** (2 / 3);
      return (a * (argLatRate + 360 * revPerDay2 * d) * DEG) / 86400;
    },
    /** Height above the ground (the ellipsoid), km. */
    altitudeKm: (jd) => geodetic(positionKm(jd), jd).heightKm,
    /** The point on the ground straight below: { latDeg, lonDeg }. */
    subpoint(jd) {
      const { latDeg, lonDeg } = geodetic(positionKm(jd), jd);
      return { latDeg, lonDeg };
    },
    inShadow: (jd) => shaded(positionKm(jd), sunDir(jd)),
    /** How much sunlight reaches it, 0 (in Earth's shadow) to 1, fading over the shadow's edge. */
    sunlight(jd) {
      const p = positionKm(jd);
      const along = dot(p, sunDir(jd));
      if (along >= 0) return 1;
      const edge = Math.sqrt(Math.max(0, dot(p, p) - along * along)) - RE; // km outside the shadow
      const x = Math.min(1, Math.max(0, (edge + FADE_KM) / (2 * FADE_KM)));
      return x * x * (3 - 2 * x);
    },
    /**
     * The next time after jd it passes into Earth's shadow ('sunset') or out
     * of it ('sunrise'), to the second, or null if it stays in sunlight for
     * the next two orbits (when the orbit faces the Sun nearly edge-on).
     */
    nextLightChange(jd) {
      // The Sun's direction turns a tenth of a degree in two orbits: straight between its ends will do.
      const span = 2 / revPerDay;
      const s0 = sunDir(jd), s1 = sunDir(jd + span);
      const sunAt = (t) => {
        const f = (t - jd) / span;
        const v = [0, 1, 2].map((k) => s0[k] + f * (s1[k] - s0[k]));
        const l = len(v);
        return v.map((c) => c / l);
      };
      const shadedAt = (t) => shaded(positionKm(t), sunAt(t));
      const step = 30 / 86400;
      const was = shadedAt(jd);
      for (let t = jd + step; t < jd + span; t += step) {
        if (shadedAt(t) === was) continue;
        let lo = t - step, hi = t;
        while (hi - lo > 0.2 / 86400) {
          const mid = (lo + hi) / 2;
          if (shadedAt(mid) === was) lo = mid;
          else hi = mid;
        }
        return { jd: hi, kind: was ? 'sunrise' : 'sunset' };
      }
      return null;
    },
  };
}
