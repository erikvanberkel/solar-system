import * as THREE from 'three';
import { createPathLine } from './pathLine.js';
import { createPathRefiner } from './pathRefine.js';
import { turnDeg, piecesFor } from './pathCorners.js';
import { KM_PER_UNIT } from './units.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { mapHeliocentric } from '../scale.js';

// Times around "now" at which the path gets extra points, so the line runs
// exactly through the spacecraft however far the camera zooms in.
export const FINE_STEPS_DAYS = [0];
for (let k = 0; k <= 21; k++) FINE_STEPS_DAYS.push(2 ** k / 86400, -(2 ** k) / 86400);
FINE_STEPS_DAYS.sort((a, b) => a - b);
const MAX_GAPS = 8;
const MAX_EXTRA = 16384; // points a frame may add where the path turns sharply
const MAX_REFINED = 4096; // points a frame may add where the line as seen still shows corners
const NEW_PER_FRAME = 300; // of those, how many may be worked out afresh in one frame: the rest are kept from earlier frames
const KEPT_MAX = 20000;

const viewProjection = new THREE.Matrix4();

/**
 * A flight's whole path (see createFlight) drawn through the system: bright
 * where it has flown, faint where it is still to go. Each sampled point is
 * mapped when first drawn at a scale and kept until the scale changes; the
 * points around now are worked out every frame. Where the path turns sharply
 * at a sample, the stretches either side of it get points in between, so a
 * tight pass looks like a curve and not like corners. How sharp a bend looks
 * also depends on the view (a camera following the spacecraft sees its path
 * almost end-on), so each frame the line gets more points wherever it strays
 * visibly from the curve as the camera sees it (see createPathRefiner). Where the bodies the
 * flight passes (`flight.bodyIds`) were at each sample does not change with
 * the scale, so it is kept, and a change of scale only maps the samples again.
 * `shows(sampleJd, jd)`, if
 * given, picks the stretches drawn at time jd, with breaks between them (a
 * flight that loops for years shows only the loops around now).
 * `carried`, if given, is { body, weight(sampleJd) }: the path is drawn moved
 * along with that body (one the flight passes), by `weight` (0 to 1) of how
 * far the body has been shown to move since the sample's time. Loops round a
 * planet are then drawn round the planet, not strung out along the planet's
 * own way round the Sun: Mercury moves a hundred times the width of
 * MESSENGER's orbit in the time of one turn.
 */
export function createFlightPath({ flight, color, shows = () => true, carried = null }) {
  const n = flight.times.length;
  const weight = (jd) => (carried ? carried.weight(jd) : 0);
  // Samples as displayed at scale shownT[i], scene-frame km, less their share
  // (sampleWeight[i]) of where the carrying body was shown at their time.
  const shown = new Array(n);
  const shownT = new Float64Array(n).fill(-1);
  const sampleWeight = Float64Array.from(flight.times, weight);
  const between = new Array(n); // the points between samples i and i + 1, as displayed at scale betweenT[i]
  const betweenT = new Float64Array(n).fill(-1);
  const planetsAt = new Array(n); // where the flight's bodies were at sample i, once asked for
  const room = n + MAX_EXTRA + FINE_STEPS_DAYS.length + MAX_REFINED;
  const path = createPathLine({ color, capacity: room + 2 * MAX_GAPS });
  const refiner = createPathRefiner(room);
  // The points added for the view, by their times: as displayed at scale refinedT, like `shown`.
  const refined = new Map();
  let refinedT = -1;
  const unitsOut = [0, 0, 0];

  function samplePlanets(i) {
    if (!planetsAt[i]) {
      const all = heliocentricPositions(flight.times[i]);
      planetsAt[i] = Object.fromEntries(flight.bodyIds.map((id) => [id, all[id]]));
    }
    return planetsAt[i];
  }
  /** The path at time jd as displayed at scale t, less `w` of where the carrying body was shown then. */
  function pointAt(jd, t, planets, w) {
    const km = eclToScene(flight.displayKm(jd, t, planets));
    if (w > 0) {
      const body = eclToScene(mapHeliocentric(planets[carried.body], t));
      for (let k = 0; k < 3; k++) km[k] -= w * body[k];
    }
    return km;
  }
  function sample(i, t) {
    if (shownT[i] !== t) {
      shown[i] = pointAt(flight.times[i], t, samplePlanets(i), sampleWeight[i]);
      shownT[i] = t;
    }
    return shown[i];
  }
  const turnAt = (i, t) => (i > 0 && i < n - 1 ? turnDeg(sample(i - 1, t), sample(i, t), sample(i + 1, t)) : 0);

  function pointsBetween(i, t) {
    if (betweenT[i] !== t) {
      const pieces = piecesFor(turnAt(i, t), turnAt(i + 1, t));
      const points = [];
      for (let k = 1; k < pieces; k++) {
        const jd = flight.times[i] + ((flight.times[i + 1] - flight.times[i]) * k) / pieces;
        const w = weight(jd);
        points.push({ jd, km: pointAt(jd, t, heliocentricPositions(jd), w), w });
      }
      between[i] = points;
      betweenT[i] = t;
    }
    return between[i];
  }

  return {
    line: path.line,
    /**
     * Redraws the path for time jd at scale t; nowKm is where the spacecraft
     * is drawn (scene-frame km). `seenBy` is { camera, widthPx, heightPx }:
     * the camera and the size of its picture, for which the line is smoothed.
     */
    draw(jd, t, originKm, nowKm, seenBy = null) {
      const times = flight.times;
      const bodyNow = carried ? eclToScene(mapHeliocentric(heliocentricPositions(jd)[carried.body], t)) : null;
      /** A point kept less `w` of where the carrying body was, put back by where the body is now: scene units from the origin. */
      const units = (km, w) => {
        for (let k = 0; k < 3; k++) unitsOut[k] = (km[k] + (w > 0 ? w * bodyNow[k] : 0) - originKm[k]) / KM_PER_UNIT;
        return unitsOut;
      };
      let skipped = false;
      const add = (km, w, pointJd) => {
        const at = units(km, w);
        refiner.add(pointJd, at[0], at[1], at[2], skipped);
        skipped = false;
      };
      const consider = (i) => {
        if (shows(times[i], jd)) add(sample(i, t), sampleWeight[i], times[i]);
        else skipped = true;
      };
      refiner.begin();
      let f = 0;
      // The points around now that come before limitJd.
      const fineBefore = (limitJd) => {
        for (; f < FINE_STEPS_DAYS.length && jd + FINE_STEPS_DAYS[f] <= limitJd; f++) {
          const offset = FINE_STEPS_DAYS[f];
          const w = weight(jd + offset);
          if (offset === 0) add(nowKm, 0, jd);
          else if (shows(jd + offset, jd)) add(pointAt(jd + offset, t, heliocentricPositions(jd + offset), w), w, jd + offset);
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
          add(p.km, p.w, p.jd);
        }
      }
      fineBefore(Infinity);

      if (seenBy) {
        if (refinedT !== t || refined.size > KEPT_MAX) refined.clear();
        refinedT = t;
        let fresh = 0;
        seenBy.camera.updateMatrixWorld();
        viewProjection.multiplyMatrices(seenBy.camera.projectionMatrix, seenBy.camera.matrixWorldInverse);
        refiner.refine({
          matrix: viewProjection.elements,
          width: seenBy.widthPx,
          height: seenBy.heightPx,
          pointAt(pointJd) {
            let kept = refined.get(pointJd);
            if (!kept) {
              if (fresh >= NEW_PER_FRAME) return null;
              fresh++;
              const w = weight(pointJd);
              kept = { km: pointAt(pointJd, t, heliocentricPositions(pointJd), w), w };
              refined.set(pointJd, kept);
            }
            return units(kept.km, kept.w);
          },
        });
      }

      path.begin();
      refiner.each((pointJd, x, y, z, breakBefore) => {
        if (breakBefore) path.gap();
        path.pushUnits(x, y, z, pointJd - jd);
      });
      path.end();
    },
  };
}
