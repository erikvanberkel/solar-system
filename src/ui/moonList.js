// What the list of bodies shows and which planet in it is open. No page here, so
// the tests can use it.
import { BODIES } from '../data/bodies.js';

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
