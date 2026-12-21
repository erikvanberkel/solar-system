// The frame a model's shadow picture is taken in. Pure logic; src/scene/modelShadow.js draws with it.
import { cross, unit } from '../astro/vec3.js';

/**
 * The view along the sunlight that just holds a sphere: for the camera, `eye`
 * (on the sphere, toward the Sun) and its axes `x`, `y` and `z` (z toward the
 * Sun); for the materials, `matrix` (column-major 4×4), which takes a point to
 * its place in the picture (0 … 1 across and up) and its depth (0 on the Sun's
 * side of the sphere, 1 on the far side, more beyond). `centre` and `toSun` are
 * along the same axes, in the unit of `radius`.
 */
export function shadowFrame(centre, toSun, radius) {
  const z = unit(toSun);
  // Across: square to the sunlight and to whichever axis the sunlight is farthest from.
  const least = Math.abs(z[0]) <= Math.abs(z[1]) && Math.abs(z[0]) <= Math.abs(z[2]) ? [1, 0, 0]
    : Math.abs(z[1]) <= Math.abs(z[2]) ? [0, 1, 0] : [0, 0, 1];
  const x = unit(cross(least, z));
  const y = cross(z, x);
  const h = 0.5 / radius;
  const row = (axis, sign) => {
    const s = sign * h;
    return [s * axis[0], s * axis[1], s * axis[2], 0.5 - s * (axis[0] * centre[0] + axis[1] * centre[1] + axis[2] * centre[2])];
  };
  const rx = row(x, 1), ry = row(y, 1), rz = row(z, -1);
  return {
    eye: [centre[0] + radius * z[0], centre[1] + radius * z[1], centre[2] + radius * z[2]],
    x,
    y,
    z,
    matrix: [
      rx[0], ry[0], rz[0], 0,
      rx[1], ry[1], rz[1], 0,
      rx[2], ry[2], rz[2], 0,
      rx[3], ry[3], rz[3], 1,
    ],
  };
}
