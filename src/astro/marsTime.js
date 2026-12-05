// Mars time: the Mars Sol Date, local mean solar time and rover sol numbers.
// Follows Mars24 (Allison & McEwen 2000, NASA GISS). The app's clock is UTC;
// Mars24 wants Terrestrial Time, so TT−UTC is added here.

import { jdFromUTC } from './time.js';

const SOL_DAYS = 1.0274912517; // days in a Mars solar day
const LEAP_2015 = jdFromUTC(2015, 6, 1);
const LEAP_2017 = jdFromUTC(2017, 0, 1);

/** TT−UTC in seconds: 67.184 before 2015-07-01, 68.184 until 2017-01-01, 69.184 after. */
function ttMinusUtcSeconds(jdUtc) {
  if (jdUtc < LEAP_2015) return 67.184;
  return jdUtc < LEAP_2017 ? 68.184 : 69.184;
}

/** Mars Sol Date (sols since the Mars24 epoch) at the prime meridian. */
export function marsSolDate(jdUtc) {
  const jdTt = jdUtc + ttMinusUtcSeconds(jdUtc) / 86400;
  return (jdTt - 2451549.5) / SOL_DAYS + 44796.0 - 0.0009626;
}

// Sol date at a longitude (east positive): whole numbers are local midnights.
const localSolDate = (jdUtc, lonEDeg) => marsSolDate(jdUtc) + lonEDeg / 360;

/** Local mean solar time in hours, in [0, 24), at a longitude in degrees east. */
export function lmstHours(jdUtc, lonEDeg) {
  const frac = localSolDate(jdUtc, lonEDeg) % 1;
  return 24 * (frac < 0 ? frac + 1 : frac);
}

/** The sol number at a site: 0 is the sol the rover landed on. site = { lonDeg, landingJd }. */
export function solAt(jdUtc, site) {
  return Math.floor(localSolDate(jdUtc, site.lonDeg)) - Math.floor(localSolDate(site.landingJd, site.lonDeg));
}

/** The UTC Julian date when it is `hours` local mean solar time on `sol` at the site. */
export function jdOfSol(sol, hours, site) {
  const target = Math.floor(localSolDate(site.landingJd, site.lonDeg)) + sol + hours / 24;
  const msd = target - site.lonDeg / 360;
  const jdTt = (msd - 44796.0 + 0.0009626) * SOL_DAYS + 2451549.5;
  // TT−UTC depends on the UTC date, so settle it from a first guess.
  const guess = jdTt - 69.184 / 86400;
  return jdTt - ttMinusUtcSeconds(guess) / 86400;
}

/** The same sol as jdUtc, at `holdHours` local mean solar time. */
export function heldJd(jdUtc, site, holdHours) {
  return jdOfSol(solAt(jdUtc, site), holdHours, site);
}
