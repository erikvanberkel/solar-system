// Holding the light at a rover's site. When the clock runs so fast that the Sun
// would race across the sky, the date shown moves a whole sol at a time, at the
// same local time each sol, so the ground does not flicker between day and
// night. The time that really runs on underneath is kept here, for the rover to
// glide along its route by.
import { heldJd } from '../astro/marsTime.js';
import { MAX_FRAME_DT } from '../astro/time.js';

/**
 * `site` is { lonDeg, landingJd }; the light is held at `holdHours` local time
 * while the clock runs faster than `fastSpeed` (seconds a second, either way),
 * from the landing on. `steer(clock)` is to be called once a frame, right after
 * the clock has ticked. `timeJd(clockJd)` is the time running underneath (the
 * clock's own when the light is not held). `reset(jd)` tells it of a jump.
 */
export function createLightHold({ site, holdHours = 15, fastSpeed = 3600 }) {
  let running = null; // the time underneath, while holding
  let lastJd = null; // where the last steer left the clock
  const holding = () => running !== null;

  function steer(clock) {
    const advance = lastJd === null ? 0 : clock.jd - lastJd;
    // More than a frame can bring is a jump (a step, Now): the clock is where it says.
    const jumped = Math.abs(advance) > (2 * Math.abs(clock.speed) * MAX_FRAME_DT) / 86400 + 1e-9;
    const now = holding() && !jumped ? running + advance : clock.jd;
    if (Math.abs(clock.speed) > fastSpeed && now >= site.landingJd) {
      running = now;
      clock.jd = heldJd(running, site, holdHours);
    } else {
      if (holding()) clock.jd = now;
      running = null;
    }
    lastJd = clock.jd;
  }

  return {
    steer,
    reset(jd) {
      if (holding()) running = jd;
      lastJd = jd;
    },
    timeJd: (clockJd) => (holding() ? running : clockJd),
    get holding() {
      return holding();
    },
  };
}
