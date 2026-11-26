/** A pointer press counts as a click only if it barely moved (a drag rotates the view). */
export function isClick(down, up, thresholdPx = 5) {
  return Math.hypot(up.x - down.x, up.y - down.y) < thresholdPx;
}

/**
 * Whether a click on body `id` should start a flight: always for another body,
 * and for the focused body too when the camera is far from its usual framing
 * (e.g. clicking the Sun in the overview).
 */
export function shouldFocusOnClick({ id, focusId, cameraDistanceKm, frameDistanceKm }) {
  if (!id) return false;
  return id !== focusId || cameraDistanceKm > 3 * frameDistanceKm;
}
