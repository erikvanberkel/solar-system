// A path drawn through its points in straight stretches shows corners where
// it bends between them, and how sharp they look depends on the view: seen
// almost end-on by a camera that follows a spacecraft, a bend of a few degrees
// is a plain corner. Here the points of one frame are looked at as they fall
// on the screen, and where a stretch strays visibly from the curve it gets
// more points. Pure logic, used by flightPath.js.

const TOLERANCE_PX = 0.25; // a stretch may stray this far from the curve before it gets more points
const MAX_PASSES = 12; // each pass halves the stretches that still stray
const MIN_STEP_DAYS = 2 ** -20; // a twelfth of a second: no stretch is split finer

/**
 * The time (days) to split the stretch from a to b at: the roundest binary
 * fraction of a day strictly between them (a whole day before a half, a half
 * before a quarter), or null when none is left that is not finer than a
 * twelfth of a second. The same time comes out while the ends move about, so
 * a point worked out for it one frame serves the next.
 */
export function splitTime(a, b) {
  if (!(b > a)) return null;
  // The first step with a multiple in between is the coarsest one: start above the stretch's own length.
  for (let step = 2 ** (Math.floor(Math.log2(b - a)) + 2); step >= MIN_STEP_DAYS; step /= 2) {
    const t = (Math.floor(a / step) + 1) * step;
    if (t < b) return t;
  }
  return null;
}

/** How much of the ray from (ox, oy) along (dx, dy) lies in the picture, half-sizes hw × hh: its length in pixels. */
function rayInPicture(ox, oy, dx, dy, hw, hh) {
  let from = 0, to = Infinity;
  for (let axis = 0; axis < 2; axis++) {
    const o = axis ? oy : ox, d = axis ? dy : dx, h = axis ? hh : hw;
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(o) > h) return 0;
      continue;
    }
    const t1 = (-h - o) / d, t2 = (h - o) / d;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return to > from ? to - from : 0;
}

/**
 * Holds the points of a line for one frame, up to `capacity` of them, and
 * adds points where the line as seen strays from the curve.
 *
 * `begin()` starts a frame. `add(jd, x, y, z, breakBefore)` gives the next
 * point, in the order of their times (a second point at the same time is
 * dropped); `breakBefore` leaves the line broken between it and the one
 * before. `refine` adds the points, `each` reads them all back.
 */
export function createPathRefiner(capacity) {
  const jd = new Float64Array(capacity), xyz = new Float64Array(3 * capacity), broken = new Uint8Array(capacity);
  let count = 0;
  // Each point as it falls on the screen (pixels from the middle), and its depth (none or less: behind the eye).
  const sx = new Float64Array(capacity), sy = new Float64Array(capacity), depth = new Float64Array(capacity);
  // Each stretch, from point i to the next: its direction on screen, and how much of it can be seen (pixels; 0 for none).
  const dirX = new Float64Array(capacity), dirY = new Float64Array(capacity), seenPx = new Float64Array(capacity);
  const cut = new Uint8Array(capacity); // whether one end of the stretch is behind the eye
  const turn = new Float64Array(capacity); // how far the line turns on screen at point i, radians
  const split = new Uint8Array(capacity);

  /**
   * Works out how the points `from` to `to` fall on the screen and marks the
   * stretches among them that stray. Gives the first and the last one marked,
   * or null. A stretch is judged with its neighbours, so the two stretches
   * at each end of the span are only judged where the line itself ends there.
   */
  function look(m, hw, hh, from, to) {
    for (let i = from; i <= to; i++) {
      const x = xyz[3 * i], y = xyz[3 * i + 1], z = xyz[3 * i + 2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      depth[i] = w;
      if (w > 0) {
        sx[i] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * hw;
        sy[i] = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * hh;
      }
    }
    for (let i = from; i < to; i++) {
      seenPx[i] = 0;
      cut[i] = 0;
      const j = i + 1;
      if (broken[j]) continue;
      if (depth[i] > 0 && depth[j] > 0) {
        const dx = sx[j] - sx[i], dy = sy[j] - sy[i];
        const l = Math.sqrt(dx * dx + dy * dy);
        if (!(l > 1e-9)) continue;
        dirX[i] = dx / l;
        dirY[i] = dy / l;
        seenPx[i] = l;
        continue;
      }
      if (!(depth[i] > 0) && !(depth[j] > 0)) continue;
      // One end behind the eye: the stretch runs from the end in front off the picture, toward the point
      // on it at half that end's depth.
      const s = depth[i] > 0 ? i : j, o = depth[i] > 0 ? j : i;
      const f = depth[s] / 2 / (depth[s] - depth[o]);
      const x = xyz[3 * s] + f * (xyz[3 * o] - xyz[3 * s]);
      const y = xyz[3 * s + 1] + f * (xyz[3 * o + 1] - xyz[3 * s + 1]);
      const z = xyz[3 * s + 2] + f * (xyz[3 * o + 2] - xyz[3 * s + 2]);
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      let dx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * hw - sx[s];
      let dy = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * hh - sy[s];
      const l = Math.sqrt(dx * dx + dy * dy);
      if (!(l > 1e-9)) continue;
      dx /= l;
      dy /= l;
      seenPx[i] = rayInPicture(sx[s], sy[s], dx, dy, hw, hh);
      cut[i] = 1;
      // The direction is kept as from point i to the next.
      dirX[i] = s === i ? dx : -dx;
      dirY[i] = s === i ? dy : -dy;
    }
    for (let i = from; i <= to; i++) {
      turn[i] = 0;
      if (i === from || i === to || !(depth[i] > 0) || !(seenPx[i - 1] > 0) || !(seenPx[i] > 0)) continue;
      const cross = Math.abs(dirX[i - 1] * dirY[i] - dirY[i - 1] * dirX[i]);
      const dot = dirX[i - 1] * dirX[i] + dirY[i - 1] * dirY[i];
      turn[i] = dot > 0.98 ? cross : Math.atan2(cross, dot); // a small angle is its own sine
    }
    let first = -1, last = -1;
    const lo = from === 0 ? 0 : from + 1, hi = to === count - 1 ? to - 1 : to - 2;
    for (let i = lo; i <= hi; i++) {
      split[i] = 0;
      const l = seenPx[i];
      if (!(l > 0)) continue;
      // A curve that turns by `turn` where two stretches meet bows out from a stretch of length l
      // next to it by about turn × l² / 4 (l + its neighbour's length).
      const before = i > from && turn[i] > 0 ? (turn[i] * l * l) / (4 * (l + seenPx[i - 1])) : 0;
      const after = i + 1 < to && turn[i + 1] > 0 ? (turn[i + 1] * l * l) / (4 * (l + seenPx[i + 1])) : 0;
      const stray = before > after ? before : after;
      if (!(stray > TOLERANCE_PX)) continue;
      // In the picture, or near enough for the curve it stands for to be.
      if (!cut[i] && (Math.min(sx[i], sx[i + 1]) > hw + stray || Math.max(sx[i], sx[i + 1]) < -hw - stray
        || Math.min(sy[i], sy[i + 1]) > hh + stray || Math.max(sy[i], sy[i + 1]) < -hh - stray)) continue;
      split[i] = 1;
      if (first < 0) first = i;
      last = i;
    }
    return first < 0 ? null : { first, last };
  }

  /**
   * Puts a point in each marked stretch from `first` to `last`, as far as
   * there is room and `pointAt` gives them. Gives how many, and whether there
   * were more to be had.
   */
  function insert(first, last, pointAt) {
    const found = []; // from the last back
    let more = true;
    for (let i = last; i >= first && count + found.length < capacity; i--) {
      if (!split[i]) continue;
      const t = splitTime(jd[i], jd[i + 1]);
      if (t === null) continue;
      const p = pointAt(t);
      if (!p) {
        more = false;
        break;
      }
      found.push({ before: i + 1, t, x: p[0], y: p[1], z: p[2] });
    }
    // Room is made for all of them in one go, from the far end back: each point moves once.
    let end = count;
    found.forEach(({ before, t, x, y, z }, k) => {
      const to = before + found.length - k;
      jd.copyWithin(to, before, end);
      xyz.copyWithin(3 * to, 3 * before, 3 * end);
      broken.copyWithin(to, before, end);
      end = before;
      const at = to - 1;
      jd[at] = t;
      xyz[3 * at] = x;
      xyz[3 * at + 1] = y;
      xyz[3 * at + 2] = z;
      broken[at] = 0;
    });
    count += found.length;
    return { added: found.length, more };
  }

  return {
    begin() {
      count = 0;
    },
    add(pointJd, x, y, z, breakBefore = false) {
      if (count >= capacity || (count > 0 && !breakBefore && jd[count - 1] === pointJd)) return;
      jd[count] = pointJd;
      xyz[3 * count] = x;
      xyz[3 * count + 1] = y;
      xyz[3 * count + 2] = z;
      broken[count] = breakBefore ? 1 : 0;
      count++;
    },
    /**
     * Adds points where the line strays from the curve by more than a quarter
     * of a pixel in a picture `width` × `height` pixels, seen through `matrix`:
     * the camera's projection times its view (16 numbers, as three keeps
     * them), for points in the units they were added in. `pointAt(jd)` gives
     * the curve's point at a time, as [x, y, z], or null when no more are to
     * be had this frame: the line is then left as far as it got.
     */
    refine({ matrix, width, height, pointAt }) {
      // The whole line once; after that only round where points went in.
      let from = 0, to = count - 1;
      for (let pass = 0; pass < MAX_PASSES && to > from; pass++) {
        const marked = look(matrix, width / 2, height / 2, from, to);
        if (!marked) return;
        const { added, more } = insert(marked.first, marked.last, pointAt);
        if (added === 0 || !more) return;
        from = Math.max(0, marked.first - 2);
        to = Math.min(count - 1, marked.last + added + 3);
      }
    },
    get count() {
      return count;
    },
    /** Calls fn(jd, x, y, z, breakBefore) for each point, in order. */
    each(fn) {
      for (let i = 0; i < count; i++) fn(jd[i], xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2], broken[i] === 1);
    },
  };
}
