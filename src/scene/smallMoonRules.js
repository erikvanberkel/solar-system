// When and how the small moons are drawn and picked. Pure logic (no three.js),
// so it can be tested; smallMoons.js draws what these decide. A "dot" here is a
// small moon's mark on screen, drawn as a small open ring.
import { BODY_BY_ID } from '../data/bodies.js';
import { smoothstep } from '../scale.js';
import { systemOf } from './inSystem.js';

// The dots are at full strength out to this many times the system's shown size, and gone from this many.
const FADE_FROM = 4;
const FADE_TO = 10;
// Rings fainter than this are not drawn.
const GONE = 0.001;

/**
 * Which small moons are drawn: `rocks`, the planet whose moons all are (as
 * rocks, and as rings while small on screen, if ringsOn), and `always`, the small
 * moon in focus, which stays drawn whatever hides the others. The planet is the
 * focus's system, while the focus is a planet or one of its moons; none while a
 * scenario is running (the story stays about the spacecraft).
 */
export function drawnMoons({ focusId, scenarioRunning }) {
  return { rocks: scenarioRunning ? null : systemOf(focusId), always: BODY_BY_ID[focusId]?.small ? focusId : null };
}

/**
 * Are the drawn moons marked with rings, which name a moon pointed at? Not while
 * a scenario is running, and not while the names are off: the Labels switch, or
 * the whole interface hidden (H, or the cinematic view, Z). The rocks stay.
 */
export function ringsOn({ scenarioRunning, labelsVisible, uiHidden }) {
  return !scenarioRunning && labelsVisible && !uiHidden;
}

/** How strongly the dots show (0…1): they fade out, in log distance, as the view pulls far back from the system. */
export function dotsOpacity({ cameraDistanceKm, systemShownKm }) {
  const near = Math.log(FADE_FROM * systemShownKm);
  const far = Math.log(FADE_TO * systemShownKm);
  return 1 - smoothstep(near, far, Math.log(cameraDistanceKm));
}

/** Are rings of this strength (see dotsOpacity; 0 while they are off) drawn at all? */
export const ringsShow = (ringStrength) => ringStrength > GONE;

/**
 * How many of the `drawn` moons can be pointed at, the one in focus (`always`)
 * being drawn first: all of them while their rings show, otherwise only the one
 * in focus, which stays drawn and can be pointed at however far back the view is.
 */
export function pickableCount({ drawn, ringStrength, always }) {
  if (ringsShow(ringStrength)) return drawn;
  return always ? 1 : 0;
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
