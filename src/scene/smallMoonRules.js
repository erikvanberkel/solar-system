// When and how the small moons are drawn and picked. Pure logic (no three.js),
// so it can be tested; smallMoons.js draws what these decide. A "dot" here is a
// small moon's mark on screen, drawn as a small open ring.
import { BODY_BY_ID } from '../data/bodies.js';
import { smoothstep } from '../scale.js';
import { systemOf } from './inSystem.js';

// The dots are at full strength out to this many times the system's shown size, and gone from this many.
const FADE_FROM = 4;
const FADE_TO = 10;

/**
 * The planet whose small moons show as dots: the focus's system, while the
 * focus is a planet or one of its moons. None while a scenario is running (the
 * story stays about the spacecraft) or while the Labels switch is off.
 */
export function dotsPlanet({ focusId, scenarioRunning, labelsVisible }) {
  if (scenarioRunning || !labelsVisible) return null;
  return systemOf(focusId);
}

/** How strongly the dots show (0…1): they fade out, in log distance, as the view pulls far back from the system. */
export function dotsOpacity({ cameraDistanceKm, systemShownKm }) {
  const near = Math.log(FADE_FROM * systemShownKm);
  const far = Math.log(FADE_TO * systemShownKm);
  return 1 - smoothstep(near, far, Math.log(cameraDistanceKm));
}

/**
 * Which small moons are drawn: `rocks`, the planet whose moons all are (as
 * rocks, and as dots while small on screen), and `always`, the small moon in
 * focus, which stays drawn whatever hides the dots.
 */
export function drawnMoons({ focusId, dotsPlanetId }) {
  return { rocks: dotsPlanetId, always: BODY_BY_ID[focusId]?.small ? focusId : null };
}

/**
 * The moon pointed at: of the dots `[{ id, x, y, radiusPx }]` (screen pixels),
 * the one whose centre is nearest the pointer at (x, y), within `reachPx` of a
 * small one or anywhere on a big one; null if none is.
 */
export function nearestDot({ x, y, dots, reachPx = 8 }) {
  let found = null;
  let best = Infinity;
  for (const dot of dots) {
    const d = Math.hypot(dot.x - x, dot.y - y);
    if (d <= Math.max(reachPx, dot.radiusPx) && d < best) {
      found = dot.id;
      best = d;
    }
  }
  return found;
}
