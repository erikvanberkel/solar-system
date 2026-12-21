// Simulation time: Julian dates, the speed ladder and the clock.
// UTC is treated as TT. The ~69 s between them is nothing for the planets, but
// puts the fastest moons, Phobos and Metis, up to about a degree along their orbits.

export const J2000_JD = 2451545.0;
export const MAX_FRAME_DT = 0.25; // seconds; longer frames (tab switches) are clamped
export const DEFAULT_SPEED = 3600; // simulated seconds per real second

export const YEAR_S = 31557600; // Julian year
export const MONTH_S = YEAR_S / 12;

const LABELS = new Map([
  [1, 'Real time'],
  [60, '1 min/s'],
  [3600, '1 hour/s'],
  [21600, '6 hours/s'],
  [86400, '1 day/s'],
  [604800, '1 week/s'],
  [MONTH_S, '1 month/s'],
  [YEAR_S, '1 year/s'],
]);

const FORWARD = [...LABELS.keys()];
/** Signed speeds in simulated seconds per real second, ascending. */
export const SPEED_LADDER = [...FORWARD.map((s) => -s).reverse(), ...FORWARD];

export function jdFromDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

/** The Julian date of a UTC time given as for Date.UTC (year, month from 0, day, …). */
export const jdFromUTC = (...args) => jdFromDate(new Date(Date.UTC(...args)));

export function dateFromJd(jd) {
  return new Date(Math.round((jd - 2440587.5) * 86400000));
}

export function centuriesSinceJ2000(jd) {
  return (jd - J2000_JD) / 36525;
}

function nearestIndex(speed) {
  let best = 0;
  for (let i = 1; i < SPEED_LADDER.length; i++) {
    if (Math.abs(SPEED_LADDER[i] - speed) < Math.abs(SPEED_LADDER[best] - speed)) best = i;
  }
  return best;
}

/** Next speed on the signed ladder in direction dir (+1 faster/forward, -1 slower/reverse). */
export function stepSpeed(speed, dir) {
  const i = Math.min(SPEED_LADDER.length - 1, Math.max(0, nearestIndex(speed) + dir));
  return SPEED_LADDER[i];
}

// Clock speeds a scenario's pacing picks from (simulated seconds per second): finer than the ladder.
const NICE_SPEEDS = [10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, MONTH_S];

/** The fastest of the nice speeds not above limit (the slowest if all are). */
export function nicestSpeed(limit) {
  return NICE_SPEEDS.reduce((best, s) => (s <= limit ? s : best), NICE_SPEEDS[0]);
}

/** Label for a speed: its ladder name, or for a speed off the ladder (set by a scenario) a plain one. */
export function speedLabel(speed) {
  const abs = Math.abs(speed);
  let label = LABELS.get(abs);
  if (!label) {
    const units = [[YEAR_S, 'year'], [MONTH_S, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'min'], [1, 's']];
    const [size, unit] = units.find(([u]) => abs >= u) ?? units[units.length - 1];
    const n = Number((abs / size).toPrecision(2));
    label = unit === 's' || unit === 'min' ? `${n} ${unit}/s` : `${n} ${unit}${n === 1 ? '' : 's'}/s`;
  }
  return speed < 0 ? `−${label}` : label;
}

export function createClock({ jd, speed = DEFAULT_SPEED }) {
  return {
    jd,
    speed,
    paused: false,
    /** Whoever paces the clock (a scenario's Auto pace), as `{ step(dir) }`: while set, the speed buttons go to it. */
    pacer: null,
    tick(realDt) {
      if (!this.paused) this.jd += (this.speed * Math.min(realDt, MAX_FRAME_DT)) / 86400;
      return this.jd;
    },
    togglePause() {
      this.paused = !this.paused;
    },
    faster() {
      if (this.pacer) this.pacer.step(1);
      else this.speed = stepSpeed(this.speed, 1);
    },
    slower() {
      if (this.pacer) this.pacer.step(-1);
      else this.speed = stepSpeed(this.speed, -1);
    },
    setNow(date = new Date()) {
      this.jd = jdFromDate(date);
    },
  };
}
