import { createPathLine } from './pathLine.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';

// Times around "now" at which the path gets extra points, so the line runs
// exactly through the spacecraft however far the camera zooms in.
const FINE_STEPS_DAYS = [0];
for (let k = 0; k <= 21; k++) FINE_STEPS_DAYS.push(2 ** k / 86400, -(2 ** k) / 86400);
FINE_STEPS_DAYS.sort((a, b) => a - b);

/**
 * A flight's whole path (see createFlight) drawn through the system: bright
 * where it has flown, faint where it is still to go. Each sampled point is
 * mapped when first drawn at a scale and kept until the scale changes; the
 * points around now are worked out every frame. `shows(sampleJd, jd)`, if
 * given, picks the stretches drawn at time jd, with breaks between them (a
 * flight that loops for years shows only the loops around now).
 */
export function createFlightPath({ flight, color, shows = () => true }) {
  const n = flight.times.length;
  const shown = new Array(n); // samples as displayed at scale shownT[i], scene-frame km
  const shownT = new Float64Array(n).fill(-1);
  const MAX_GAPS = 8;
  const path = createPathLine({ color, capacity: n + FINE_STEPS_DAYS.length + 2 * MAX_GAPS });

  function sample(i, t) {
    if (shownT[i] !== t) {
      const jd = flight.times[i];
      shown[i] = eclToScene(flight.displayKm(jd, t, heliocentricPositions(jd)));
      shownT[i] = t;
    }
    return shown[i];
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
      let i = 0;
      for (const offset of FINE_STEPS_DAYS) {
        for (; i < n && times[i] < jd + offset; i++) consider(i);
        const at = jd + offset;
        if (offset === 0) add(nowKm, 0);
        else if (shows(at, jd)) add(eclToScene(flight.displayKm(at, t, heliocentricPositions(at))), offset);
        else skipped = true;
      }
      for (; i < n; i++) consider(i);
      path.end();
    },
  };
}
