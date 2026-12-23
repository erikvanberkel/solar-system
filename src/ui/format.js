// Human-readable numbers for the info card and the date display.
const AU_KM = 149597870.7;
const LIGHT_KM_S = 299792.458;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A whole number with thousands separated: "12,345". */
export const formatThousands = (n) => Math.round(n).toLocaleString('en-US');

/** The same, to the nearest hundred: "12,300". */
export const formatHundreds = (n) => formatThousands(Math.round(n / 100) * 100);

export function formatKm(km) {
  if (km < 1e6) return `${formatThousands(km)} km`;
  if (km < 1e9) return `${(km / 1e6).toFixed(1)} million km`;
  return `${(km / 1e9).toFixed(2)} billion km`;
}

const EARTH_KG = 5.9722e24;
// Below this many Earths a mass is given in kilograms.
const KG_BELOW_EARTHS = 1e-6;
const SUPERSCRIPT = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

/**
 * A mass given in Earths, as the card shows it: "95.2 Earths", a small one to
 * three figures ("0.0000181 Earths"), and one so small that it would be a
 * string of zeros in kilograms instead ("1.06 × 10¹⁶ kg").
 */
export function formatMass(earths) {
  if (earths < KG_BELOW_EARTHS) {
    const [digits, power] = (earths * EARTH_KG).toExponential(2).split('e');
    return `${digits} × 10${[...String(Number(power))].map((c) => SUPERSCRIPT[c]).join('')} kg`;
  }
  const figures = earths < 0.0001
    ? earths.toLocaleString('en-US', { maximumSignificantDigits: 3 })
    : earths.toLocaleString('en-US', { maximumFractionDigits: 4 }).replace('-', '−');
  return `${figures} Earth${earths === 1 ? '' : 's'}`;
}

export function formatAu(km) {
  const au = km / AU_KM;
  return `${au.toFixed(au < 0.1 ? 4 : 2)} AU`;
}

/** A distance both ways: "1.2 million km · 0.0080 AU". */
export const formatDistance = (km) => `${formatKm(km)} · ${formatAu(km)}`;

export function formatLightTime(km) {
  const s = km / LIGHT_KM_S;
  if (s < 60) return `${s.toFixed(1)} s`;
  if (s < 3600) {
    const total = Math.round(s);
    return `${Math.floor(total / 60)} min ${total % 60} s`;
  }
  return hoursMinutes(Math.round(s / 60));
}

const hoursMinutes = (totalMin) => `${Math.floor(totalMin / 60)} h ${totalMin % 60} min`;

/** A count with its word: "1 day", "2 days". */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Rotation period; negative means retrograde. */
export function formatHours(h) {
  const a = Math.abs(h);
  const text = a < 48 ? hoursMinutes(Math.round(a * 60)) : `${(a / 24).toFixed(1)} days`;
  return h < 0 ? `${text} (retrograde)` : text;
}

export function formatDays(d) {
  return d < 730.5 ? `${d.toFixed(2)} days` : `${(d / 365.25).toFixed(2)} years`;
}

/** The time of day in UTC, as hours and minutes: "07:05". */
export const formatTimeUTC = (date) => date.toISOString().slice(11, 16);

export const formatDateTimeUTC = (date) => `${formatDateUTC(date)} ${formatTimeUTC(date)} UTC`;

export function formatDateUTC(date) {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Time to go until something, from a count of days: "in 12 days", or "just passed" once it is behind. */
export function formatCountdown(days) {
  return days > 0 ? `in ${formatElapsed(days)}` : 'just passed';
}

/** Elapsed time from a count of days: hours and minutes, then days, then years and days. */
export function formatElapsed(days) {
  if (days < 1) return hoursMinutes(Math.round(days * 1440));
  const years = Math.floor(days / 365.25);
  const rest = Math.floor(days - years * 365.25);
  return years === 0 ? plural(rest, 'day') : `${plural(years, 'year')} ${plural(rest, 'day')}`;
}
