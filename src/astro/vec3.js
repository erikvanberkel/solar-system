// Plain [x, y, z] vector arithmetic, for code that works in arrays rather than THREE.Vector3.

/** a + k b. */
export const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scaled = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (v) => Math.hypot(v[0], v[1], v[2]);
/** Distance between two points. */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** v scaled to length 1; a zero vector gives the x axis. */
export const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};

/** The angle between two unit vectors, radians. */
export const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/** v turned by `angle` (radians) round the unit vector `axis` (Rodrigues). */
export function turned(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), x = cross(axis, v), d = dot(axis, v) * (1 - c);
  return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d];
}

/** v made longer along the unit vector `axis`, by `k` times what it has that way: this makes a sphere of a globe flattened along the axis. */
export const stretched = (v, axis, k) => add(v, axis, k * dot(v, axis));
