// Auto pace: the clock pacing itself to a scenario's story.

const CRUISE = [4, 2]; // between steps the clock runs this many times as fast, or half that as a step nears
const LEAD_S = 1; // and never so fast that it would be at a step sooner than this, in seconds on screen
const FASTEST = 16; // the speed buttons take the pace up to this many times its own ...
const SLOWEST = 1 / 8; // ... and down to this share of it
const SHARES = new Map([[0.5, '½'], [0.25, '¼'], [0.125, '⅛']]);

/**
 * How many times faster than `speed` (simulated seconds per second) the clock
 * may run at `jd`, for a story with the given `steps`: four times between
 * steps, once within one, and in between no faster than would bring it to a
 * step, or have taken it from one, in a second on screen. A step is
 * `{ jd, jumpJd }`, the moment itself and where its lead-in starts, and lasts
 * as long after the moment as before it, or to its `endJd` if it has one, and
 * for at least as long as Auto pace is slowed for it (`slow`, see
 * milestoneSlow in flight.js).
 */
export function cruiseFactor(steps, jd, speed) {
  let awayDays = Infinity;
  for (const m of steps) {
    const slowDays = m.slow ? m.slow[0] : 0;
    const start = Math.min(m.jumpJd, m.jd - slowDays);
    const end = Math.max(m.endJd ?? 2 * m.jd - m.jumpJd, m.jd + slowDays);
    if (jd >= start && jd <= end) return 1;
    awayDays = Math.min(awayDays, jd < start ? start - jd : jd - end);
  }
  if (awayDays === Infinity) return 1;
  const limit = (awayDays * 86400) / LEAD_S;
  return CRUISE.find((factor) => speed * factor <= limit) ?? 1;
}

/**
 * The clock pacing itself: `speed()` gives the speed for the clock's time,
 * and between the story's steps (`steps()`, if given: see cruiseFactor) it
 * runs faster than that. While it is on, the speed buttons double and halve
 * its pace and leave it on; it lets go when turned off in the card, when
 * anything else sets the clock's speed, and on reaching `endJd()`, where it
 * stops the clock. `jd()` is the story's time, where that is not the clock's.
 */
export function createAutoPace({ clock, speed, endJd, steps = null, jd = () => clock.jd }) {
  let on = false;
  let set = 0; // the speed it last gave the clock
  let times = 1; // how many times its own pace the speed buttons have set
  const pace = () => {
    const own = speed() * times;
    set = own * (steps ? cruiseFactor(steps(), jd(), own) : 1);
    clock.speed = set;
  };
  const pacer = {
    step(dir) {
      times = Math.min(FASTEST, Math.max(SLOWEST, times * 2 ** dir));
      pace();
    },
  };
  const take = () => {
    on = true;
    clock.pacer = pacer;
    pace();
  };
  const letGo = () => {
    on = false;
    if (clock.pacer === pacer) clock.pacer = null;
  };
  const toggle = () => {
    if (on) {
      letGo();
      return;
    }
    times = 1;
    clock.paused = false;
    take();
  };
  return {
    get on() {
      return on;
    },
    /** Changes whenever the card's Clock control would read differently. */
    get key() {
      return on ? times : 'off';
    },
    /** Takes the clock, as a jump to a step does. */
    start: take,
    /** Lets go of the clock, as the scenario does when it stops: started again, it runs at its own pace. */
    stop() {
      letGo();
      times = 1;
    },
    update(now) {
      if (!on || clock.paused) return;
      if (clock.speed !== set) {
        letGo();
        return;
      }
      const end = endJd();
      if (now >= end) {
        clock.jd = end;
        clock.paused = true;
        letGo();
      } else {
        pace();
      }
    },
    /** The card's Clock control. */
    control: () => ({
      label: 'Clock',
      options: [{
        label: on && times !== 1 ? `Auto pace ×${SHARES.get(times) ?? times}` : 'Auto pace',
        active: on,
        select: toggle,
      }],
    }),
  };
}
