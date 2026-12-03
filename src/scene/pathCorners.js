// Where a drawn path turns too sharply between its samples to look like a
// curve, it is drawn in more pieces. Pure logic, used by flightPath.js.

const MAX_TURN_DEG = 4; // a corner sharper than this shows as a corner
const MAX_PIECES = 12;

/** The angle, in degrees, a path turns through at b on its way from a to c; 0 where it stands still. */
export function turnDeg(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const lu = Math.hypot(u[0], u[1], u[2]);
  const lv = Math.hypot(v[0], v[1], v[2]);
  if (!(lu > 0 && lv > 0)) return 0;
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** How many pieces to draw the stretch between two samples in, given how far the path turns at each of them. */
export function piecesFor(turnAtStartDeg, turnAtEndDeg) {
  const turn = Math.max(turnAtStartDeg, turnAtEndDeg);
  if (!(turn > MAX_TURN_DEG)) return 1;
  return Math.min(MAX_PIECES, Math.ceil(turn / MAX_TURN_DEG));
}
