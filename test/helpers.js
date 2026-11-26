// Small vector helpers shared by the tests.
export const len = (v) => Math.hypot(v[0], v[1], v[2]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (v) => {
  const l = len(v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const angleDeg = (a, b) => {
  const c = dot(a, b) / (len(a) * len(b));
  return (Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI;
};
export const relErr = (a, b) => Math.abs(a - b) / Math.abs(b);
export function assertClose(actual, expected, tol, msg = '') {
  for (let i = 0; i < expected.length; i++) {
    if (!(Math.abs(actual[i] - expected[i]) <= tol)) {
      throw new Error(`${msg} component ${i}: ${actual[i]} vs ${expected[i]} (tol ${tol})`);
    }
  }
}
