/** On-screen radius in pixels of a sphere of `radius` at `distance` (same units). */
export function screenRadiusPx(radius, distance, fovDeg, viewportHeightPx) {
  return (radius / (distance * Math.tan((fovDeg * Math.PI) / 360))) * (viewportHeightPx / 2);
}
