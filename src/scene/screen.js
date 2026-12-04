/**
 * Is point p hidden from a camera at c behind a sphere (centre, radius)? Points
 * as { x, y, z } (three.js vectors will do), all in the same units.
 */
export function hiddenBehind(p, c, centre, radius) {
  const ax = p.x - c.x, ay = p.y - c.y, az = p.z - c.z;
  const bx = c.x - centre.x, by = c.y - centre.y, bz = c.z - centre.z;
  const A = ax * ax + ay * ay + az * az;
  const B = 2 * (bx * ax + by * ay + bz * az);
  const C = bx * bx + by * by + bz * bz - radius * radius;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return false;
  const s = (-B - Math.sqrt(disc)) / (2 * A);
  return s > 0 && s < 1;
}

/** On-screen radius in pixels of a sphere of `radius` at `distance` (same units). */
export function screenRadiusPx(radius, distance, fovDeg, viewportHeightPx) {
  return (radius / (distance * Math.tan((fovDeg * Math.PI) / 360))) * (viewportHeightPx / 2);
}
