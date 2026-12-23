// Where a drawn path turns too sharply between its samples to look like a
// curve, it is drawn in more pieces. Pure logic, used by flightPath.js.

import { dot, len, sub } from '../astro/vec3.js';

const MAX_TURN_DEG = 4; // a corner sharper than this shows as a corner
const MAX_PIECES = 12;

/** The angle, in degrees, a path turns through at b on its way from a to c; 0 where it stands still. */
export function turnDeg(a, b, c) {
  const u = sub(b, a), v = sub(c, b);
  const lu = len(u), lv = len(v);
  if (!(lu > 0 && lv > 0)) return 0;
  const cos = dot(u, v) / (lu * lv);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** How many pieces to draw the stretch between two samples in, given how far the path turns at each of them. */
export function piecesFor(turnAtStartDeg, turnAtEndDeg) {
  const turn = Math.max(turnAtStartDeg, turnAtEndDeg);
  if (!(turn > MAX_TURN_DEG)) return 1;
  return Math.min(MAX_PIECES, Math.ceil(turn / MAX_TURN_DEG));
}
