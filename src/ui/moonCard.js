// What the info card says about a small moon: only what is known, and how it is known.
import { BODY_BY_ID, CATALOG_BY_ID, moonsOf } from '../data/bodies.js';
import { periodDays } from '../astro/moons.js';
import { formatKm, formatDays } from './format.js';

// Beyond this a moon of a planet with no major moons counts as outer.
const OUTER_FALLBACK_KM = 3e6;

/** Is the moon out beyond its planet's major moons? */
function isOuter(record) {
  const major = moonsOf(record.parent).major;
  const edge = major.length ? Math.max(...major.map((b) => CATALOG_BY_ID[b.id].orbit.aKm)) : OUTER_FALLBACK_KM;
  return record.catalog.orbit.aKm > edge;
}

// An estimated size comes from a table of sizes. For an outer moon, seen only
// as a point of light, that is an estimate from its brightness; an inner one's
// may come from spacecraft pictures too, so the card does not say how.
function diameter({ radiusKm, radiusFrom }, outer) {
  if (radiusKm == null) return 'not measured';
  if (radiusFrom === 'estimated') return `about ${formatKm(2 * radiusKm)}${outer ? ' (estimated from its brightness)' : ''}`;
  return formatKm(2 * radiusKm);
}

function discovered({ year, announced, by }) {
  if (year == null) return null;
  const when = announced != null && announced !== year ? `${year}, announced ${announced}` : `${year}`;
  return by ? `${when} · ${by}` : when;
}

function description(record, outer) {
  const { orbit, radiusKm, radiusFrom } = record.catalog;
  const planet = BODY_BY_ID[record.parent].name;
  let text = `One of ${planet}'s ${outer ? 'outer' : 'inner'} moons`;
  if (orbit.iDeg > 90) text += ', a captured body circling backwards';
  text += `, ${formatKm(orbit.aKm)} out.`;
  if (radiusKm == null) text += ' Its size has not been measured, so the size and shape shown are made up.';
  else if (radiusFrom === 'measured') text += ' Spacecraft have photographed it; the shape shown here is not its own.';
  else if (outer) text += ' It has never been seen up close; the shape shown is made up.';
  else text += ' The shape shown is made up.';
  return text;
}

/** The card for a small moon: `{ name, type, color, facts, description, legend }`. */
export function smallMoonCard(record) {
  const c = record.catalog;
  const planet = BODY_BY_ID[record.parent].name;
  const outer = isOuter(record);
  const facts = [['Diameter', diameter(c, outer)]];
  facts.push(['Orbit', `${formatDays(periodDays(record.id))} (around ${planet})${c.orbit.iDeg > 90 ? ', backwards' : ''}`]);
  facts.push(['Mean distance', formatKm(c.orbit.aKm)]);
  facts.push(['Orbit shape', `eccentricity ${c.orbit.e.toFixed(2)} · tilted ${c.orbit.iDeg.toFixed(1)}°`]);
  if (c.group) facts.push(['Family', `${c.group} group`]);
  const found = c.discovered && discovered(c.discovered);
  if (found) facts.push(['Discovered', found]);
  return { name: record.name, type: record.type, color: record.color, facts, description: description(record, outer), legend: null };
}

/** Live rows: a moon whose place along its orbit is only a guess says so. */
export function smallMoonLiveRows(record) {
  return record.catalog.placeKnown === false ? [['Place along its orbit', 'not known']] : [];
}
