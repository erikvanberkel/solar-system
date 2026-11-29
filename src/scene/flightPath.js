import { createPathLine } from './pathLine.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { mapNearPlanets } from '../scale.js';

// Times around "now" at which the path gets extra points, so the line runs
// exactly through the spacecraft however far the camera zooms in.
const FINE_STEPS_DAYS = [0];
for (let k = 0; k <= 21; k++) FINE_STEPS_DAYS.push(2 ** k / 86400, -(2 ** k) / 86400);
FINE_STEPS_DAYS.sort((a, b) => a - b);

/**
 * A flight's whole path (see createFlight) drawn through the system: bright
 * where it has flown, faint where it is still to go. Its sampled points are
 * mapped once per scale; the points around now are worked out every frame.
 */
export function createFlightPath({ flight, color }) {
  const samples = flight.times.map((jd) => {
    const planets = heliocentricPositions(jd);
    return { jd, p: flight.positionKm(jd, planets), anchors: flight.anchors(planets) };
  });
  const shown = samples.map(() => [0, 0, 0]); // samples as displayed at scale shownT, scene-frame km
  let shownT = -1;
  const path = createPathLine({ color, capacity: samples.length + FINE_STEPS_DAYS.length });

  return {
    line: path.line,
    /** Redraws the path for time jd at scale t; nowKm is where the spacecraft is drawn (scene-frame km). */
    draw(jd, t, originKm, nowKm) {
      if (t !== shownT) {
        for (let i = 0; i < samples.length; i++) shown[i] = eclToScene(mapNearPlanets(samples[i].p, t, samples[i].anchors));
        shownT = t;
      }
      path.begin();
      let i = 0;
      for (const offset of FINE_STEPS_DAYS) {
        for (; i < samples.length && samples[i].jd < jd + offset; i++) path.push(shown[i], originKm, samples[i].jd - jd);
        const fine = offset === 0 ? nowKm : eclToScene(flight.displayKm(jd + offset, t, heliocentricPositions(jd + offset)));
        path.push(fine, originKm, offset);
      }
      for (; i < samples.length; i++) path.push(shown[i], originKm, samples[i].jd - jd);
      path.end();
    },
  };
}
