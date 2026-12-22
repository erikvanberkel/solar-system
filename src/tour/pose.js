// Camera poses for a guided tour. A pose is where the camera stands and what it
// looks at, seen from the body in focus (scene axes, km):
// { focus, at, look (a direction), up, fov (degrees, top to bottom), pivot (what a drag turns round) }.
import { cross, dot, len, sub, unit } from '../astro/vec3.js';

const DEG = Math.PI / 180;
export const NORTH = [0, 1, 0]; // ecliptic north, up in the scene

export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const scaled = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
export const mix = (a, b, w) => a + (b - a) * w;
/** From a to b in equal ratios: for distances, sizes and lenses, which look even that way. */
export const mixLog = (a, b, w) => a * (b / a) ** w;
export const ease = (u) => { const x = Math.min(1, Math.max(0, u)); return x * x * (3 - 2 * x); };
/** 0 before `from`, 1 after `to`, eased between. */
export const ramp = (u, from, to) => ease((u - from) / (to - from));

/** v turned by `angle` (radians) round the unit vector `axis`. */
export function turned(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), x = cross(axis, v), d = dot(axis, v) * (1 - c);
  return [0, 1, 2].map((k) => v[k] * c + x[k] * s + axis[k] * d);
}

/** Two unit vectors square to the line of sight: to the right, and up in the picture. */
export function screenAxes(look, up) {
  const right = unit(cross(look, up));
  return { right, over: cross(right, look) };
}

// Places in the picture are given as [x, y] in half picture heights from the
// middle (y = 1 the top edge, x to the right), so they keep their shape whatever
// the lens. On an upright phone the sides come closer than that, and x shrinks with them.
const WIDE_ASPECT = 1.25; // pictures narrower than this are drawn with a wider lens and closer in at the sides

/** The lens (degrees, top to bottom) that shows on a screen of this aspect what `fov` was chosen to show. */
export function lensFor(fov, aspect) {
  if (aspect >= WIDE_ASPECT) return fov;
  const wider = Math.min(1.9, WIDE_ASPECT / aspect);
  return Math.min(110, (2 * Math.atan(Math.tan((fov * DEG) / 2) * wider)) / DEG);
}
const squeeze = (x, aspect) => x * Math.min(1, Math.max(0.35, aspect / WIDE_ASPECT));

/** The direction seen at [x, y] of the picture. */
export function directionAt([x, y], { look, up, fov, aspect }) {
  const { right, over } = screenAxes(look, up);
  const t = Math.tan((fov * DEG) / 2);
  return unit([0, 1, 2].map((k) => look[k] + t * (squeeze(x, aspect) * right[k] + y * over[k])));
}

/** The line of sight that puts the direction `dir` at [x, y] of the picture. */
export function lookPutting(dir, place, { up, fov, aspect }) {
  let look = dir;
  // The picture's axes turn with the line of sight, so home in on it.
  for (let i = 0; i < 12; i++) look = unit(add(look, sub(dir, directionAt(place, { look, up, fov, aspect }))));
  return look;
}

/**
 * Close to a spacecraft in focus with something far off behind it: the far thing
 * (in direction `toFar`) at place `farAt` of the picture, the craft at `nearAt`,
 * `distance` km from the camera.
 */
export function overShoulder({ focus, toFar, farAt, nearAt, distance, fov, up = NORTH, aspect }) {
  const lens = lensFor(fov, aspect);
  const view = { up, fov: lens, aspect };
  const look = lookPutting(unit(toFar), farAt, view);
  const toCraft = directionAt(nearAt, { look, ...view });
  return { focus, at: scaled(toCraft, -distance), look, up, fov: lens, pivot: [0, 0, 0] };
}

/**
 * Looking at the focus (or a point `target` km from it) from `at`, with it at `place`
 * of the picture. For a `chart`, seen from far off, a narrow picture is given by
 * going farther back instead of a wider lens, so that all of it stays in, undistorted.
 */
export function lookingAt({ focus, at: from, target = [0, 0, 0], place = [0, 0], fov, up = NORTH, aspect, chart = false }) {
  const lens = chart ? fov : lensFor(fov, aspect);
  const at = chart ? add(target, sub(from, target), Math.max(1, WIDE_ASPECT / aspect)) : from;
  const look = lookPutting(unit(sub(target, at)), place, { up, fov: lens, aspect });
  return { focus, at, look, up, fov: lens, pivot: target };
}

/** Where a point (km from the focus) is in the picture: [x, y] with ±1 at the edges, and whether it is before the camera. */
export function placeInPicture(point, pose, aspect) {
  const d = sub(point, pose.at);
  const { right, over } = screenAxes(pose.look, pose.up);
  const depth = dot(d, pose.look), t = Math.tan((pose.fov * DEG) / 2);
  return { x: dot(d, right) / (depth * t * aspect), y: dot(d, over) / (depth * t), ahead: depth > 0 };
}

/**
 * A pose with the viewer's own turn on it: round its pivot by `yaw` and `pitch`
 * (radians), and `zoom` times as far from it. With no turn it is the pose itself.
 */
export function withTurn(pose, { yaw, pitch, zoom }) {
  if (yaw === 0 && pitch === 0 && zoom === 1) return pose;
  const { right } = screenAxes(pose.look, pose.up);
  // Not over the top: the line of sight stays short of straight up or down.
  const height = Math.asin(Math.max(-1, Math.min(1, dot(pose.look, pose.up))));
  const tip = Math.max(-1.5 - height, Math.min(1.5 - height, pitch));
  const spin = (v) => turned(turned(v, right, tip), pose.up, yaw);
  const from = sub(pose.at, pose.pivot);
  return { ...pose, at: add(pose.pivot, scaled(spin(from), len(from) > 0 ? zoom : 1)), look: spin(pose.look) };
}
