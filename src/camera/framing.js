// Framing for first-person views: which way to look so that something stays
// in the picture without being stared at.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Half-angle (radians) of the widest cone round the line of sight that fits
 * in the picture, for a camera's vertical field of view (degrees) and aspect.
 */
export function viewConeRadians(fovDeg, aspect) {
  const v = (fovDeg * Math.PI) / 360;
  return Math.min(v, Math.atan(Math.tan(v) * aspect));
}

const EDGE = 0.75; // how far out toward the edge of the picture a kept-in-view target may sit

/**
 * Which way a first-person camera should look to face `ahead` as nearly as it
 * can while `target` stays in the picture, three-quarters of the way to the
 * edge at most. `camera` gives the lens: { fov (degrees, vertical), aspect }.
 */
export function lookKeepingInView(ahead, target, camera) {
  return keepInView(ahead, target, EDGE * viewConeRadians(camera.fov, camera.aspect));
}

/**
 * The direction nearest to `ahead` that keeps `target` within maxAngle
 * (radians) of the line of sight: `ahead` itself when the target is already
 * that close, otherwise turned toward the target just far enough. All unit
 * vectors.
 */
export function keepInView(ahead, target, maxAngle) {
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(ahead, target))));
  if (angle <= maxAngle) return ahead;
  if (Math.PI - angle < 1e-6) {
    // Straight behind: any way round will do; turn over the top.
    const side = Math.abs(target[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const up = unit(side.map((x, k) => x - dot(side, target) * target[k]));
    return target.map((x, k) => Math.cos(maxAngle) * x + Math.sin(maxAngle) * up[k]);
  }
  // Along the great circle from the target toward ahead, maxAngle from the target.
  const s = Math.sin(angle);
  const wt = Math.sin(angle - maxAngle) / s, wa = Math.sin(maxAngle) / s;
  return unit(target.map((x, k) => wt * x + wa * ahead[k]));
}
