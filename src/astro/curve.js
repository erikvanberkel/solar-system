/**
 * A smooth curve through `knots` ([x, y], x rising) that never overshoots them:
 * where they climb it climbs, where they are level it is level (Fritsch and
 * Carlson's monotone cubic). Beyond its ends it keeps their values. `slopes`
 * may give a knot's slope, by its place in the list. Gives { at(x), slopeAt(x) }.
 */
export function createCurve(knots, slopes = {}) {
  const n = knots.length;
  const rise = knots.slice(1).map(([x, y], i) => (y - knots[i][1]) / (x - knots[i][0]));
  const slope = knots.map((_, i) => {
    if (slopes[i] !== undefined) return slopes[i];
    if (i === 0 || i === n - 1) return rise[Math.min(i, n - 2)];
    const a = rise[i - 1], b = rise[i];
    if (a * b <= 0) return 0;
    const h0 = knots[i][0] - knots[i - 1][0], h1 = knots[i + 1][0] - knots[i][0];
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  });
  const piece = (x) => {
    let i = n - 2;
    while (i > 0 && x < knots[i][0]) i--;
    const h = knots[i + 1][0] - knots[i][0];
    return { i, h, u: (x - knots[i][0]) / h };
  };
  return {
    at(x) {
      if (x <= knots[0][0]) return knots[0][1];
      if (x >= knots[n - 1][0]) return knots[n - 1][1];
      const { i, h, u } = piece(x), v = 1 - u;
      return knots[i][1] * (1 + 2 * u) * v * v + slope[i] * h * u * v * v + knots[i + 1][1] * u * u * (3 - 2 * u) - slope[i + 1] * h * u * u * v;
    },
    slopeAt(x) {
      if (x < knots[0][0] || x > knots[n - 1][0]) return 0;
      const { i, h, u } = piece(x);
      return (6 * u * (1 - u) * (knots[i + 1][1] - knots[i][1])) / h + slope[i] * (1 - u) * (1 - 3 * u) + slope[i + 1] * u * (3 * u - 2);
    },
  };
}
