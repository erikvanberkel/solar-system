// What the list of bodies shows, which planet in it is open and which row is
// marked. No page here, so the tests can use it.
import { BODIES, BODY_BY_ID } from '../data/bodies.js';

/** The list's own rows: the Sun, the planets and Pluto, each with its number of moons. */
export function listRows() {
  return BODIES.filter((b) => !b.parent || b.parent === 'sun').map((body) => ({ body, moonCount: body.facts.moons }));
}

/**
 * The planet open in the list after the focus moves. Moving into another system
 * opens that one. Within a system the list is left alone, so a planet closed by
 * hand stays closed, except that a flight brings its planet back when another was
 * opened by hand. Off to the Sun or a spacecraft, nothing changes.
 */
export function nextOpen({ open, focusSystem, lastFocusSystem }) {
  if (focusSystem === null || focusSystem === undefined) return open;
  if (focusSystem !== lastFocusSystem) return focusSystem;
  return open === null ? null : focusSystem;
}

/** A planet's arrow: opens it, or closes it when it is the open one. */
export function toggleOpen(open, planetId) {
  return open === planetId ? null : planetId;
}

/**
 * The row that shows where the focus is, as `{ id, more }`: the row of body
 * `id`, or with `more` its planet's "+ N more". A body whose own row shows
 * carries the mark itself. A moon whose planet is not the `open` one marks the
 * planet; a small moon whose box is closed (`moreOpen` false) or whose row the
 * filter hides (`shownByFilter` false) marks "+ N more". Null for anything
 * that has no row, such as a spacecraft.
 */
export function markedRow({ focusId, open, moreOpen, shownByFilter }) {
  const body = BODY_BY_ID[focusId];
  if (!body) return null;
  const planet = body.parent && body.parent !== 'sun' ? body.parent : null;
  if (!planet) return { id: focusId, more: false };
  if (open !== planet) return { id: planet, more: false };
  if (body.small && !(moreOpen && shownByFilter)) return { id: planet, more: true };
  return { id: focusId, more: false };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A planet's arrow, named for a screen reader: "292 moons of Saturn". */
export const moonsLabel = (count, planetName) => `${plural(count, 'moon')} of ${planetName}`;

/** The words on the button that opens a planet's box of small moons: "+ 285 more", "− 285 more" while open. */
export const moreText = (open, count) => `${open ? '−' : '+'} ${count} more`;

/** That button, named for a screen reader: its words, and what they are of. */
export const moreLabel = (open, count, planetName) => `${moreText(open, count)} moon${count === 1 ? '' : 's'} of ${planetName}`;

/** Letters and digits only, in lower case: "S/2019 S 41" becomes "s2019s41". */
const bare = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The records whose name holds the text, however it is spaced, cased or punctuated. */
export function filterMoons(records, text) {
  const wanted = bare(text);
  return records.filter((r) => bare(r.name).includes(wanted));
}

/** Is a key pressed while writing in a field? Then it is not a shortcut. */
export function isTyping(event) {
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(event?.target?.tagName?.toUpperCase());
}
