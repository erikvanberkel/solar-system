import { createSmoothLine } from './smoothLine.js';
import { KM_PER_UNIT } from './units.js';

// `shown` is 0 on the two ends of a break in the line. `ahead` is days from now,
// positive for what is still to come: the part already flown is bright, the
// part to come faint.
const SHADE = /* glsl */ `
  if (vShown < 0.5) discard;
  alpha *= vAhead > 0.0 ? 0.28 : 1.0;
`;

/**
 * A flight path: a line through points given in km (doubles), redrawn every
 * frame relative to the floating origin so it stays exact at any zoom. It can
 * have breaks (see gap): each takes two extra points of the capacity.
 */
export function createPathLine({ color, capacity }) {
  const smooth = createSmoothLine({ capacity, color, opacity: 0.8, floats: ['ahead', 'shown'], shade: SHADE });
  const { positions } = smooth;
  const { ahead, shown } = smooth.values;
  const line = smooth.mesh;
  line.name = 'path';

  let count = 0;
  let broken = false;
  function put(x, y, z, aheadDays, on) {
    positions[3 * count] = x;
    positions[3 * count + 1] = y;
    positions[3 * count + 2] = z;
    ahead[count] = aheadDays;
    shown[count] = on;
    count++;
  }
  /** Adds a point given in scene units from the floating origin, and its time relative to now. */
  function pushUnits(x, y, z, aheadDays) {
    if (count + (broken ? 3 : 1) > capacity) return;
    if (broken) {
      // The last point again and this one, both unshown: the segment between them is not drawn.
      const k = 3 * (count - 1);
      put(positions[k], positions[k + 1], positions[k + 2], ahead[count - 1], 0);
      put(x, y, z, aheadDays, 0);
      broken = false;
    }
    put(x, y, z, aheadDays, 1);
  }
  return {
    line,
    /** Starts a new frame's worth of points. */
    begin() {
      count = 0;
      broken = false;
    },
    /** Leaves a break in the line before the next point. */
    gap() {
      broken = count > 0;
    },
    /** Adds a point: scene-frame km, the floating origin in km, and its time relative to now. */
    push(pKm, originKm, aheadDays) {
      pushUnits((pKm[0] - originKm[0]) / KM_PER_UNIT, (pKm[1] - originKm[1]) / KM_PER_UNIT, (pKm[2] - originKm[2]) / KM_PER_UNIT, aheadDays);
    },
    pushUnits,
    end() {
      smooth.commit(count);
    },
  };
}
