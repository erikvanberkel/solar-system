import { createPathLine } from './pathLine.js';
import { turnDeg, piecesFor } from './pathCorners.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';

// Times around "now" at which the path gets extra points, so the line runs
// exactly through the spacecraft however far the camera zooms in.
export const FINE_STEPS_DAYS = [0];
for (let k = 0; k <= 21; k++) FINE_STEPS_DAYS.push(2 ** k / 86400, -(2 ** k) / 86400);
FINE_STEPS_DAYS.sort((a, b) => a - b);
const MAX_GAPS = 8;
const MAX_EXTRA = 16384; // points a frame may add where the path turns sharply

/**
 * A flight's whole path (see createFlight) drawn through the system: bright
 * where it has flown, faint where it is still to go. Each sampled point is
 * mapped when first drawn at a scale and kept until the scale changes; the
 * points around now are worked out every frame. Where the path turns sharply
 * at a sample, the stretches either side of it get points in between, so a
 * tight pass looks like a curve and not like corners. Where the bodies the
 * flight passes (`flight.bodyIds`) were at each sample does not change with
 * the scale, so it is kept, and a change of scale only maps the samples again.
 * `shows(sampleJd, jd)`, if
 * given, picks the stretches drawn at time jd, with breaks between them (a
 * flight that loops for years shows only the loops around now).
 */
export function createFlightPath({ flight, color, shows = () => true }) {
  const n = flight.times.length;
  const shown = new Array(n); // samples as displayed at scale shownT[i], scene-frame km
  const shownT = new Float64Array(n).fill(-1);
  const between = new Array(n); // the points between samples i and i + 1, as displayed at scale betweenT[i]
  const betweenT = new Float64Array(n).fill(-1);
  const planetsAt = new Array(n); // where the flight's bodies were at sample i, once asked for
  const path = createPathLine({ color, capacity: n + MAX_EXTRA + FINE_STEPS_DAYS.length + 2 * MAX_GAPS });

  function samplePlanets(i) {
    if (!planetsAt[i]) {
      const all = heliocentricPositions(flight.times[i]);
      planetsAt[i] = Object.fromEntries(flight.bodyIds.map((id) => [id, all[id]]));
    }
    return planetsAt[i];
  }
  function sample(i, t) {
    if (shownT[i] !== t) {
      shown[i] = eclToScene(flight.displayKm(flight.times[i], t, samplePlanets(i)));
      shownT[i] = t;
    }
    return shown[i];
  }
  const shownAt = (jd, t) => eclToScene(flight.displayKm(jd, t, heliocentricPositions(jd)));
  const turnAt = (i, t) => (i > 0 && i < n - 1 ? turnDeg(sample(i - 1, t), sample(i, t), sample(i + 1, t)) : 0);

  function pointsBetween(i, t) {
    if (betweenT[i] !== t) {
      const pieces = piecesFor(turnAt(i, t), turnAt(i + 1, t));
      const points = [];
      for (let k = 1; k < pieces; k++) {
        const jd = flight.times[i] + ((flight.times[i + 1] - flight.times[i]) * k) / pieces;
        points.push({ jd, km: shownAt(jd, t) });
      }
      between[i] = points;
      betweenT[i] = t;
    }
    return between[i];
  }

  return {
    line: path.line,
    /** Redraws the path for time jd at scale t; nowKm is where the spacecraft is drawn (scene-frame km). */
    draw(jd, t, originKm, nowKm) {
      const times = flight.times;
      let skipped = false;
      const add = (pKm, aheadDays) => {
        if (skipped) path.gap();
        skipped = false;
        path.push(pKm, originKm, aheadDays);
      };
      const consider = (i) => {
        if (shows(times[i], jd)) add(sample(i, t), times[i] - jd);
        else skipped = true;
      };
      path.begin();
      let f = 0;
      // The points around now that come before limitJd.
      const fineBefore = (limitJd) => {
        for (; f < FINE_STEPS_DAYS.length && jd + FINE_STEPS_DAYS[f] <= limitJd; f++) {
          const offset = FINE_STEPS_DAYS[f];
          if (offset === 0) add(nowKm, 0);
          else if (shows(jd + offset, jd)) add(shownAt(jd + offset, t), offset);
          else skipped = true;
        }
      };
      let extra = 0;
      for (let i = 0; i < n; i++) {
        fineBefore(times[i]);
        consider(i);
        if (i === n - 1 || !shows(times[i], jd) || !shows(times[i + 1], jd)) continue;
        const points = pointsBetween(i, t);
        if (extra + points.length > MAX_EXTRA) continue;
        extra += points.length;
        for (const p of points) {
          fineBefore(p.jd);
          add(p.km, p.jd - jd);
        }
      }
      fineBefore(Infinity);
      path.end();
    },
  };
}
