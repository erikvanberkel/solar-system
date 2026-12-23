import * as THREE from 'three';
import { createPathLine } from './pathLine.js';
import { createPathRefiner } from './pathRefine.js';
import { turnDeg, piecesFor } from './pathCorners.js';
import { createPathCarry } from './pathCarry.js';
import { overlaysShown } from './overlay.js';
import { KM_PER_UNIT } from './units.js';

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
const TRACKS_MAX = 30000; // points between the samples whose tracks are kept

const ALL = [[-Infinity, Infinity]];

const viewProjection = new THREE.Matrix4();

/** The index of the first of `times` (in order) at or after jd. */
function firstFrom(times, jd) {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < jd) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * A flight's whole path (see createFlight) drawn through the system: bright
 * where it has flown, faint where it is still to go. Each sampled point is
 * mapped when first drawn at a scale and kept until the scale changes; the
 * points around now are worked out every frame. Where the path turns sharply
 * at a sample, the stretches either side of it get points in between, so a
 * tight pass looks like a curve and not like corners. How sharp a bend looks
 * also depends on the view (a camera following the spacecraft sees its path
 * almost end-on), so each frame the line gets more points wherever it strays
 * visibly from the curve as the camera sees it (see createPathRefiner). Where the
 * flight and the bodies it passes were at each point does not change with
 * the scale, so it is kept, and a change of scale only maps the points again.
 * `stretches()`, if given, gives those drawn, [[fromJd, toJd], …] in order, with breaks
 * between them (a flight that loops for years shows only the loops around now).
 * The path starts at the flight's first sample: the wait on the ground before
 * it is not drawn.
 * While the spacecraft is near a planet it passes, the stretch of path near
 * that planet is drawn moved along with it (see createPathCarry), so that a
 * launch starts at Earth and a flyby goes round the planet where it is now.
 * `carried`, if given, is { body, weight(sampleJd) }: the path is drawn moved
 * along with that body (one the flight passes) whatever the time, by `weight`
 * (0 to 1) of how far the body has been shown to move since the sample's
 * time. Loops round a planet are then drawn round the planet from the start,
 * not strung out along the planet's own way round the Sun: Mercury moves a
 * hundred times the width of MESSENGER's orbit in the time of one turn.
 */
export function createFlightPath({ flight, color, stretches = () => ALL, carried = null }) {
  const n = flight.times.length;
  const carry = createPathCarry(flight, carried);
  // Samples as displayed at scale shownT[i]: points as createPathCarry gives them.
  const shown = new Array(n);
  const shownT = new Float64Array(n).fill(-1);
  const between = new Array(n); // the points between samples i and i + 1, as displayed at scale betweenT[i]
  const betweenT = new Float64Array(n).fill(-1);
  const tracks = new Array(n); // the flight at sample i (see createPathCarry's track), once asked for
  const tracksBetween = new Map(); // and at other times
  const room = n + MAX_EXTRA + FINE_STEPS_DAYS.length + MAX_REFINED;
  const path = createPathLine({ color, capacity: room + 2 * MAX_GAPS });
  const refiner = createPathRefiner(room);
  // The points added for the view, by their times: as displayed at scale refinedT, like `shown`.
  const refined = new Map();
  let refinedT = -1;
  const unitsOut = [0, 0, 0];

  function trackAt(jd) {
    let track = tracksBetween.get(jd);
    if (!track) {
      if (tracksBetween.size >= TRACKS_MAX) tracksBetween.clear();
      track = carry.track(jd);
      tracksBetween.set(jd, track);
    }
    return track;
  }
  function sample(i, t) {
    if (shownT[i] !== t) {
      tracks[i] ??= carry.track(flight.times[i]);
      shown[i] = carry.shown(tracks[i], t);
      shownT[i] = t;
    }
    return shown[i];
  }
  // How sharply the path turns at a sample, in the shape it has when seen from close by.
  const turnAt = (i, t) => (i > 0 && i < n - 1 ? turnDeg(sample(i - 1, t).rel, sample(i, t).rel, sample(i + 1, t).rel) : 0);

  function pointsBetween(i, t) {
    if (betweenT[i] !== t) {
      const pieces = piecesFor(turnAt(i, t), turnAt(i + 1, t));
      const points = [];
      for (let k = 1; k < pieces; k++) {
        const jd = flight.times[i] + ((flight.times[i + 1] - flight.times[i]) * k) / pieces;
        points.push({ jd, point: carry.shown(trackAt(jd), t) });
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
    draw(jd, t, originKm, nowKm, seenBy) {
      if (!path.line.visible || !overlaysShown(seenBy.camera)) return;
      const times = flight.times;
      const drawnNow = stretches();
      const shows = (at) => drawnNow.some(([from, to]) => at >= from && at <= to);
      carry.drawAt(jd, t);
      /** A place (scene-frame km) in scene units from the origin. */
      const units = (km) => {
        for (let k = 0; k < 3; k++) unitsOut[k] = (km[k] - originKm[k]) / KM_PER_UNIT;
        return unitsOut;
      };
      /** Where a point of the path is drawn now, in scene units from the origin. */
      const drawn = (point) => units(carry.place(point, unitsOut));
      let skipped = false;
      const addAt = (at, pointJd) => {
        refiner.add(pointJd, at[0], at[1], at[2], skipped);
        skipped = false;
      };
      const add = (point, pointJd) => addAt(drawn(point), pointJd);
      refiner.begin();
      let f = 0;
      // The points around now that come before limitJd.
      const fineBefore = (limitJd) => {
        for (; f < FINE_STEPS_DAYS.length && jd + FINE_STEPS_DAYS[f] <= limitJd; f++) {
          const offset = FINE_STEPS_DAYS[f];
          if (offset === 0) addAt(units(nowKm), jd);
          else if (jd + offset < times[0]) continue; // the wait on the ground
          else if (shows(jd + offset)) add(carry.point(jd + offset, t), jd + offset);
          else skipped = true;
        }
      };
      let extra = 0;
      for (let i = 0; i < n; i++) {
        fineBefore(times[i]);
        if (!shows(times[i])) {
          skipped = true;
          // On to the next stretch: there may be tens of thousands of samples in between.
          i = firstFrom(times, drawnNow.find(([from]) => from > times[i])?.[0] ?? Infinity) - 1;
          continue;
        }
        add(sample(i, t), times[i]);
        if (i === n - 1 || !shows(times[i + 1])) continue;
        const points = pointsBetween(i, t);
        if (extra + points.length > MAX_EXTRA) continue;
        extra += points.length;
        for (const p of points) {
          fineBefore(p.jd);
          add(p.point, p.jd);
        }
      }
      fineBefore(Infinity);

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
            kept = carry.shown(trackAt(pointJd), t);
            refined.set(pointJd, kept);
          }
          return drawn(kept);
        },
      });

      path.begin();
      refiner.each((pointJd, x, y, z, breakBefore) => {
        if (breakBefore) path.gap();
        path.pushUnits(x, y, z, pointJd - jd);
      });
      path.end();
    },
  };
}
