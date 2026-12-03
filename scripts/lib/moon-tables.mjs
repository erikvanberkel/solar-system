// Reads the moon tables scripts/fetch-moons.mjs downloads: JPL's mean orbital
// elements, physical parameters and discovery circumstances (HTML pages), and
// Wikipedia's "List of natural satellites" (wikitext); and the timing the
// elements table itself gives a moon. Pure functions.
import { J2000_JD } from '../../src/astro/time.js';

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', pm: '±', times: '×' };

/** A cell's text: tags dropped (a bare "<0.0002" is kept), entities read, spaces squeezed. */
const cellText = (html) => html
  .replace(/<\/?[a-z][^>]*>/gi, ' ')
  .replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Rows of cell texts of the HTML table starting at `opening` (its first tag,
 * as far as needed to tell it apart). Header rows have no <td> and are left
 * out. Cells need not be closed: JPL's physical table leaves many open.
 */
function htmlRows(html, opening) {
  const start = html.indexOf(opening);
  if (start < 0) throw new Error(`no table ${opening}`);
  const table = html.slice(start, html.indexOf('</table>', start));
  return table.split(/<tr[\s>]/).slice(1)
    .map((row) => row.split(/<td[^>]*>/).slice(1).map(cellText))
    .filter((cells) => cells.length > 0);
}

/** A table number: a dash or an empty cell is null, a trailing full stop is dropped. */
function tableNumber(text) {
  if (text === '' || text === '-') return null;
  const x = Number(text.replace(/\.$/, ''));
  return Number.isFinite(x) ? x : null;
}

/** "2000-01-01.5" (a date with a fraction of a day, TDB) as a Julian date. */
function epochJd(text) {
  const [y, m, d] = text.split('-');
  return Date.UTC(Number(y), Number(m) - 1, 1) / 86400000 + 2440587.5 + Number(d) - 1;
}

const planetId = (text) => text.toLowerCase();

/**
 * JPL's mean elements (https://ssd.jpl.nasa.gov/sats/elem/), one entry per
 * moon. A moon listed twice (Puck) is kept from the row with the later epoch.
 * Angles are degrees, `a` km, `P` days, `Papsis` and `Pnode` years; `ra` and
 * `dec` are the Laplace plane's pole (null for other frames).
 */
export function parseElements(html) {
  const out = new Map();
  for (const c of htmlRows(html, '<table id="sat_elem"')) {
    const n = (k) => tableNumber(c[k]);
    const moon = {
      planet: planetId(c[1]), name: c[2], code: Number(c[3]), ephemeris: c[4], frame: c[5],
      epochJd: epochJd(c[6]), a: n(7), e: n(8), w: n(9), M: n(10), i: n(11), node: n(12),
      P: n(13), Papsis: n(14), Pnode: n(15), ra: n(16), dec: n(17), tilt: n(18),
    };
    const key = `${moon.planet}:${moon.name}`;
    if (!out.has(key) || out.get(key).epochJd < moon.epochJd) out.set(key, moon);
  }
  return [...out.values()];
}

/** A measured value: the first number in the cell; an upper limit ("<0.0002") or a zero is none. */
function measured(text) {
  if (text.startsWith('<')) return null;
  const x = Number(text.match(/\d+(\.\d*)?/)?.[0]);
  return x > 0 ? x : null;
}

/** JPL's physical parameters (https://ssd.jpl.nasa.gov/sats/phys_par/): GM km³/s² and mean radius km. */
export function parsePhysical(html) {
  return htmlRows(html, '<table id="sat_phys_par"').map((c) => ({
    planet: planetId(c[0]), name: c[1], code: Number(c[2]), gmKm3S2: measured(c[3]), radiusKm: measured(c[6]),
  }));
}

/**
 * JPL's discovery circumstances (https://ssd.jpl.nasa.gov/sats/discovery.html).
 * The planet comes from the heading row above ("Satellites of Dwarf Planet
 * Pluto: 5"); `name` is null for a moon known only by its designations; `year`
 * is the first year given (Themisto: "1975, 2000").
 */
export function parseDiscovery(html) {
  const out = [];
  let planet = null;
  for (const c of htmlRows(html, '<table class="sat-discovery')) {
    if (c.length === 1) {
      planet = planetId(c[0].match(/Satellites of (?:Dwarf Planet )?(\w+)/)[1]);
      continue;
    }
    out.push({
      planet,
      name: c[1] || null,
      designations: c[2] ? c[2].split('=').map((s) => s.trim()) : [],
      year: Number(c[3].match(/\d{4}/)?.[0]) || null,
      by: c[4].replace(/,(\s*,)+/g, ',') || null,
    });
  }
  return out;
}

/**
 * Splits wikitext at a separator (`||` between cells, `|` after a cell's
 * attributes), but not inside [[links]] or {{templates}}.
 */
function splitTopLevel(text, separator) {
  const parts = [''];
  let depth = 0;
  for (let k = 0; k < text.length; k++) {
    const two = text.slice(k, k + 2);
    if (two === '{{' || two === '[[') depth++;
    if (two === '}}' || two === ']]') depth--;
    if (two === '{{' || two === '[[' || two === '}}' || two === ']]') {
      parts[parts.length - 1] += two;
      k++;
    } else if (depth === 0 && text.startsWith(separator, k)) {
      parts.push('');
      k += separator.length - 1;
    } else {
      parts[parts.length - 1] += text[k];
    }
  }
  return parts;
}

/** A cell's content without its attributes (`style="…" | content`, or `| content` from a line starting `||`). */
function cellContent(cell) {
  const parts = splitTopLevel(cell, '|');
  return (parts.length > 1 && /^\s*([\w-]+\s*=.*)?$/.test(parts[0]) ? parts.slice(1).join('|') : cell).trim();
}

/** The cells of one table row (header `!` or data `|`), each line's cells split at `||` or `!!`. */
function rowCells(row, mark) {
  const cells = [];
  for (const line of row.split('\n')) {
    if (line.startsWith(mark)) cells.push(...splitTopLevel(line.slice(1), mark + mark));
    else if (cells.length) cells[cells.length - 1] += `\n${line}`; // a cell carried over several lines
  }
  return cells.map(cellContent);
}

/** Wikitext as plain text: links show their label, templates and bold or italic marks go. */
function plain(wikitext) {
  let text = wikitext.replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1');
  for (let before = ''; before !== text;) [before, text] = [text, text.replace(/\{\{[^{}]*\}\}/g, '')];
  return text.replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * A radius cell: the sort key of {{sort|key|…}}, else the first {{val|…}},
 * else a plain number (the middle of a range such as "4–5"); a dash is none.
 */
function radiusOf(cell) {
  const sorted = cell.match(/\{\{sort\|\s*([\d.]+)\s*\|/);
  if (sorted) return Number(sorted[1]);
  const val = cell.match(/\{\{val\|\s*([\d.]+)/);
  if (val) return Number(val[1]);
  const range = cell.match(/([\d.]+)\s*[–-]\s*([\d.]+)/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const x = cell.match(/\d+(\.\d+)?/);
  return x ? Number(x[0]) : null;
}

const yearOf = (cell) => Number(plain(cell).match(/\b\d{4}\b/)?.[0]) || null;

/** A moon's family: the capitalised name in brackets right after its kind ("Retrograde irregular (Norse)"). */
const familyOf = (notes) => plain(notes).match(/(?:irregular|moon)\s*\(([A-Z][a-z]+)\)/)?.[1] ?? null;

/**
 * Wikipedia's "List of natural satellites" table (wikitext): one entry per
 * moon, with its estimated radius (km), the years it was found and announced,
 * and its family. Columns are found by their headings; a row whose cells do
 * not line up with the headings is left out.
 */
export function parseWikipediaList(wikitext) {
  const table = wikitext.match(/\{\|[^\n]*\n[\s\S]*?\n\|\}/g)?.find((t) => /^!.*Parent/m.test(t) && /Mean radius/.test(t));
  if (!table) throw new Error('no moons table in the wikitext');
  const text = table
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  const [head, ...rows] = text.split(/\n\|-[^\n]*/).slice(1);
  const headings = rowCells(head, '!').map(plain);
  const column = (pattern) => {
    const k = headings.findIndex((h) => pattern.test(h));
    if (k < 0) throw new Error(`no column ${pattern} in ${headings.join(', ')}`);
    return k;
  };
  const at = {
    name: column(/^Name/), parent: column(/^Parent/), radius: column(/^Mean radius/),
    year: column(/^Discovery year/), announced: column(/^Year announced/i), notes: column(/^Notes/),
  };
  return rows
    .map((row) => rowCells(row.replace(/\n\|\}[\s\S]*$/, ''), '|'))
    .filter((cells) => cells.length === headings.length)
    .map((c) => ({
      name: plain(c[at.name]),
      planet: plain(c[at.parent]).toLowerCase(),
      radiusKm: radiusOf(c[at.radius]),
      year: yearOf(c[at.year]),
      announced: yearOf(c[at.announced]),
      group: familyOf(c[at.notes]),
    }));
}

/** JPL's name as astronomers write it: S2019_S_41 → S/2019 S 41 (S2023_U1 → S/2023 U 1). */
export function displayName(jplName) {
  const m = jplName.match(/^S(\d{4})_([A-Z])_?(\d+)$/);
  return m ? `S/${m[1]} ${m[2]} ${m[3]}` : jplName;
}

/** The app's id for a moon: its name in lower case, other characters as single dashes. */
export const moonId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The key the tables are matched on: the name without spaces, slashes or underscores, in lower case. */
export const matchKey = (name) => name.replace(/[\s/_]/g, '').toLowerCase();

const wrap360 = (deg) => ((deg % 360) + 360) % 360;

/** Degrees per day for a period in days, by its size; 0 when the table gives none. */
const perDay = (periodDays) => (periodDays ? 360 / Math.abs(periodDays) : 0);

/**
 * A row of the elements table's turning rates, degrees per day: the mean
 * longitude's, the node's and the closest point's. The node turns against the
 * moon's own direction: backwards (−360/Pnode) for a moon going forward, forward
 * for one tilted over 90°. The closest point lies at node + ω, and Papsis is the
 * period of ω alone, so it turns at 360/Papsis plus the node's rate. Checked
 * against the fits to Horizons: 223 of 224 backwards moons' nodes turn forward,
 * and Phoebe's closest point turns at 0.003298°/day against 0.003434 from here;
 * the Moon's at 0.111387°/day against 0.111363.
 */
export function tableRates(row) {
  const turn = perDay(row.Pnode * 365.25);
  const node = row.i > 90 ? turn : -turn || 0; // no period: 0, not −0
  return { lon: perDay(row.P), node, peri: perDay(row.Papsis * 365.25) + node };
}

/**
 * A row's own timing (see src/astro/moonOrbits.js), for a moon Horizons has
 * no positions for: ω, M and the node at the table's epoch carried back to
 * J2000 at the given rates (tableRates).
 */
export function tableTiming(row, rates) {
  const days = row.epochJd - J2000_JD;
  const peri = row.node + row.w;
  return {
    node: [wrap360(row.node - rates.node * days), rates.node],
    peri: [wrap360(peri - rates.peri * days), rates.peri],
    lon: [wrap360(peri + row.M - rates.lon * days), rates.lon],
    wobble: null,
  };
}
