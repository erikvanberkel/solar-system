/** A pointer press counts as a click only if it barely moved (a drag rotates the view). */
export function isClick(down, up, thresholdPx = 5) {
  return Math.hypot(up.x - down.x, up.y - down.y) < thresholdPx;
}
