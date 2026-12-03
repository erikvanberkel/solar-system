// The list of bodies: a row for the Sun, each planet and Pluto. A planet's count
// of moons opens them under it, one planet at a time: its major moons, then
// "+ N more", which unfolds into a box of the small ones with a filter on top.
// What shows and when is decided in moonList.js.
import { BODY_BY_ID, moonsOf } from '../data/bodies.js';
import { systemOf } from '../scene/inSystem.js';
import { listRows, nextOpen, toggleOpen, filterMoons, markedRow, moonsLabel, moreText, moreLabel } from './moonList.js';

// The card's fold arrow: points down when open, turned to point right when closed.
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5z"/></svg>';

/** A click with the mouse lets go of the button, so Space goes on pausing the clock; from the keyboard it keeps its place. */
const letGo = (e) => {
  if (e.detail > 0) e.currentTarget.blur();
};

/**
 * Fills `nav` with the list; `pick(id)` flies to a body. Returns `setFocus(id)`,
 * to be called on every change of focus, however it came about.
 */
export function createBodyList(nav, { pick }) {
  const marked = new Map(); // body id → the row marked while it is in focus
  const planets = new Map(); // planet id → its arrow, its moons and, if it has small ones, their box
  let open = null;
  let lastFocusSystem = null;
  let focusId = null;

  /** A row that flies to a body: its dot, its name and its key. */
  function flyButton(body) {
    const b = document.createElement('button');
    b.style.setProperty('--c', body.color);
    b.innerHTML = `<span class="dot"></span><span>${body.name}</span><span class="key">${body.hotkey ?? ''}</span>`;
    b.addEventListener('click', (e) => {
      pick(body.id);
      letGo(e);
    });
    return b;
  }

  for (const { body, moonCount } of listRows()) {
    const row = document.createElement('div');
    row.className = 'body-row';
    row.style.setProperty('--c', body.color);
    row.append(flyButton(body));
    nav.append(row);
    marked.set(body.id, row);
    if (!moonCount) {
      // The space stays, so the keys line up.
      const space = document.createElement('span');
      space.className = 'moons-space';
      row.append(space);
      continue;
    }
    const toggle = document.createElement('button');
    toggle.className = 'moons-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', `moons-${body.id}`);
    toggle.setAttribute('aria-label', moonsLabel(moonCount, body.name));
    toggle.innerHTML = `<span class="count">${moonCount}</span>${ARROW}`;
    toggle.addEventListener('click', (e) => {
      setOpen(toggleOpen(open, body.id));
      mark();
      letGo(e);
    });
    row.append(toggle);
    const p = { toggle, moreOpen: false };
    planets.set(body.id, p);
    addMoons(p, body);
  }

  /** A planet's moons, under its row: the major ones, then the small ones folded behind "+ N more". */
  function addMoons(p, planet) {
    const { major, small } = moonsOf(planet.id);
    p.group = document.createElement('div');
    p.group.className = 'moons';
    p.group.id = `moons-${planet.id}`;
    p.group.hidden = true;
    nav.append(p.group);
    for (const moon of major) {
      const b = flyButton(moon);
      b.classList.add('child');
      p.group.append(b);
      marked.set(moon.id, b);
    }
    if (!small.length) return;

    p.small = small;
    p.planetName = planet.name;
    p.more = document.createElement('button');
    p.more.className = 'more';
    p.more.style.setProperty('--c', small[0].color);
    p.more.setAttribute('aria-expanded', 'false');
    p.more.setAttribute('aria-controls', `more-${planet.id}`);
    p.more.innerHTML = `<span></span>${ARROW}`;
    p.more.addEventListener('click', (e) => {
      showMore(p, !p.moreOpen);
      mark();
      letGo(e);
    });
    labelMore(p);

    p.box = document.createElement('div');
    p.box.className = 'more-box';
    p.box.id = `more-${planet.id}`;
    p.box.hidden = true;
    p.field = document.createElement('input');
    p.field.type = 'text';
    p.field.placeholder = 'filter…';
    p.field.autocomplete = 'off';
    p.field.spellcheck = false;
    p.field.setAttribute('aria-label', `Filter the moons of ${planet.name}`);
    p.field.addEventListener('input', () => filter(p));
    // The one key the field takes for itself; the window's shortcuts ignore it while typing.
    p.field.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      p.field.value = '';
      filter(p);
    });
    p.list = document.createElement('div');
    p.list.className = 'more-rows';
    p.none = document.createElement('div');
    p.none.className = 'none';
    p.none.setAttribute('role', 'status');
    p.none.textContent = 'No moon by that name';
    p.none.hidden = true;
    p.list.append(p.none);
    p.box.append(p.field, p.list);
    p.group.append(p.more, p.box);
  }

  function labelMore(p) {
    p.more.firstChild.textContent = moreText(p.moreOpen, p.small.length);
    p.more.setAttribute('aria-label', moreLabel(p.moreOpen, p.small.length, p.planetName));
  }

  /** One row per small moon, made the first time the box opens (Saturn has 285). */
  function addRows(p) {
    p.rows = new Map();
    const rows = p.small.map((moon) => {
      const b = document.createElement('button');
      b.style.setProperty('--c', moon.color);
      b.textContent = moon.name;
      b.addEventListener('click', (e) => {
        pick(moon.id);
        letGo(e);
      });
      p.rows.set(moon.id, b);
      marked.set(moon.id, b);
      return b;
    });
    p.none.before(...rows);
  }

  /** Shows the rows whose name holds the text in the field, and hides the others. */
  function filter(p) {
    if (!p.rows) return;
    const kept = new Set(filterMoons(p.small, p.field.value).map((m) => m.id));
    for (const [id, row] of p.rows) row.hidden = !kept.has(id);
    p.none.hidden = kept.size > 0;
    mark({ scroll: false }); // the field stays in view while it is typed in
  }

  /** Opens or closes a planet's box of small moons; closing it empties the field. */
  function showMore(p, on) {
    if (on && !p.rows) addRows(p);
    p.moreOpen = on;
    p.more.setAttribute('aria-expanded', String(on));
    p.box.hidden = !on;
    labelMore(p);
    if (!on && p.field.value) {
      p.field.value = '';
      filter(p);
    }
  }

  /** Opens one planet, or none; the box of the one before closes with it. */
  function setOpen(next) {
    const before = planets.get(open);
    if (next !== open && before?.more) showMore(before, false);
    open = next;
    for (const [id, p] of planets) {
      p.toggle.setAttribute('aria-expanded', String(id === open));
      p.group.hidden = id !== open;
    }
  }

  /**
   * Marks the row that shows where the focus is (see markedRow): its own, its
   * planet's or "+ N more". A small moon's own row is scrolled into view.
   */
  function mark({ scroll = true } = {}) {
    const p = planets.get(open);
    const body = BODY_BY_ID[focusId];
    const at = markedRow({
      focusId,
      open,
      moreOpen: !!p?.moreOpen,
      shownByFilter: !!body?.small && filterMoons([body], p?.field?.value).length > 0,
    });
    for (const [id, el] of marked) el.classList.toggle('active', !!at && !at.more && at.id === id);
    for (const [id, q] of planets) q.more?.classList.toggle('active', !!at?.more && at.id === id);
    if (scroll && at && !at.more && BODY_BY_ID[at.id].small) marked.get(at.id).scrollIntoView({ block: 'nearest' });
  }

  function setFocus(id) {
    focusId = id;
    const focusSystem = systemOf(id);
    setOpen(nextOpen({ open, focusSystem, lastFocusSystem }));
    lastFocusSystem = focusSystem;
    mark();
  }

  return { setFocus };
}
