// What the info card says about a small moon: only what is known, and how it is known.
import { BODY_BY_ID, CATALOG_BY_ID, moonsOf } from '../data/bodies.js';
import { periodDays } from '../astro/moons.js';
import { formatKm, formatDays } from './format.js';

// Beyond this a moon of a planet with no major moons counts as outer.
const OUTER_FALLBACK_KM = 3e6;

function diameter({ radiusKm, radiusFrom }) {
  if (radiusKm == null) return 'not measured';
  if (radiusFrom === 'estimated') return `about ${formatKm(2 * radiusKm)} (estimated from its brightness)`;
  return formatKm(2 * radiusKm);
}

function discovered({ year, announced, by }) {
  if (year == null) return null;
  const when = announced != null && announced !== year ? `${year}, announced ${announced}` : `${year}`;
  return by ? `${when} · ${by}` : when;
}

function description(record) {
  const { orbit, radiusFrom } = record.catalog;
  const planet = BODY_BY_ID[record.parent].name;
  const major = moonsOf(record.parent).major;
  const edge = major.length ? Math.max(...major.map((b) => CATALOG_BY_ID[b.id].orbit.aKm)) : OUTER_FALLBACK_KM;
  const backwards = orbit.iDeg > 90;
  let text = `One of ${planet}'s ${orbit.aKm > edge ? 'outer' : 'inner'} moons`;
  if (backwards) text += ', a captured body circling backwards';
  text += `, ${formatKm(orbit.aKm)} out.`;
  text += radiusFrom !== 'measured'
    ? ' It has never been seen up close; the shape shown is made up.'
    : ' Spacecraft have photographed it; the shape shown here is not its own.';
  return text;
}

/** The card for a small moon: `{ name, type, color, facts, description, legend }`. */
export function smallMoonCard(record) {
  const c = record.catalog;
  const planet = BODY_BY_ID[record.parent].name;
  const facts = [['Diameter', diameter(c)]];
  facts.push(['Orbit', `${formatDays(periodDays(record.id))} (around ${planet})${c.orbit.iDeg > 90 ? ', backwards' : ''}`]);
  facts.push([`From ${planet}`, `${formatKm(c.orbit.aKm)} on average`]);
  facts.push(['Orbit shape', `eccentricity ${c.orbit.e.toFixed(2)} · tilted ${c.orbit.iDeg.toFixed(1)}°`]);
  if (c.group) facts.push(['Family', `${c.group} group`]);
  const found = c.discovered && discovered(c.discovered);
  if (found) facts.push(['Discovered', found]);
  return { name: record.name, type: record.type, color: record.color, facts, description: description(record), legend: null };
}

/** Live rows: a moon whose place along its orbit is only a guess says so. */
export function smallMoonLiveRows(record) {
  return record.catalog.placeKnown === false ? [['Place along its orbit', 'not known']] : [];
}
