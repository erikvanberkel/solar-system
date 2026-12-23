import { BODIES, BODY_BY_ID, planetOf } from '../data/bodies.js';
import { smallMoonCard, smallMoonLiveRows } from './moonCard.js';
import { createBodyList } from './bodyList.js';
import { isTyping } from './moonList.js';
import { formatKm, formatDistance, formatLightTime, formatHours, formatDays, formatDateTimeUTC, formatMass } from './format.js';
import { speedLabel, dateFromJd } from '../astro/time.js';
import { plumeActivity } from '../astro/enceladus.js';
import { MOONS, moonLight } from '../astro/moons.js';
import { geysersInDaylight } from '../astro/triton.js';
import { dist as distance } from '../astro/vec3.js';

const $ = (id) => document.getElementById(id);
/** fn(value), run only when the value differs from the last one given: for writing to the page every frame. */
const onChange = (fn) => {
  let last;
  return (value) => {
    if (value === last) return;
    last = value;
    fn(value);
  };
};
const num = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 4 }).replace('-', '−');
/** The planet a moon circles, or null for anything else. */
const planetOfMoon = (body) => BODY_BY_ID[planetOf(body)] ?? null;

function factRows(body) {
  const f = body.facts;
  const rows = [
    ['Diameter', formatKm(2 * body.radiusKm)],
    ['Mass', formatMass(f.massEarths)],
    ['Gravity', `${f.gravity} m/s²`],
    ['Rotation', formatHours(f.rotationHours)],
  ];
  const planet = planetOfMoon(body);
  if (planet) rows.push(['Orbit', `${formatDays(f.orbitDays)} (around ${planet.name})`]);
  else if (f.orbitDays > 0) rows.push(['Year', formatDays(f.orbitDays)]);
  rows.push(['Axial tilt', `${f.tiltDeg}°`]);
  if (body.id !== 'sun') rows.push(['Moons', num(f.moons)]);
  rows.push([body.id === 'sun' ? 'Surface' : 'Mean temp.', `${num(f.meanTempC)} °C`]);
  return rows;
}

const dl = (rows) => rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

const bodyCard = (body) => body.small ? smallMoonCard(body) : ({
  name: body.name,
  type: body.type,
  color: body.color,
  facts: factRows(body),
  description: body.description,
  legend: null,
});

/** Whether a scenario's card stands in for the focused object's: its anchor, or one of its own objects. */
const showsCard = (s, id) => s.anchor === id || (s.ownObjects ?? []).includes(id);

/** Labelled groups of buttons: `[{ label, options: [{ label, active, select }] }]`. */
function fillControls(box, groups, onChange) {
  box.replaceChildren(
    ...groups.map((g) => {
      const row = document.createElement('div');
      row.className = 'control-row';
      const name = document.createElement('span');
      name.className = 'muted';
      name.textContent = g.label;
      const set = document.createElement('div');
      set.className = 'segmented';
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', g.label);
      for (const o of g.options) {
        const b = document.createElement('button');
        b.textContent = o.label;
        b.classList.toggle('active', o.active);
        b.setAttribute('aria-pressed', String(o.active));
        b.addEventListener('click', () => {
          o.select();
          onChange();
        });
        set.appendChild(b);
      }
      row.append(name, set);
      return row;
    }),
  );
}

/**
 * Steps along a story: `[{ id, label, note, current, done, go }]`; picking one calls go and
 * then `onChange`. A step with an `id` can be linked to (see deeplink.js).
 */
function fillSteps(list, steps, onChange) {
  list.replaceChildren(
    ...steps.map((s) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.classList.toggle('current', s.current);
      b.classList.toggle('done', !!s.done && !s.current);
      if (s.current) b.setAttribute('aria-current', 'step');
      b.innerHTML = `<span class="dot"></span><span>${s.label}</span><span class="value">${s.note}</span>`;
      b.addEventListener('click', () => {
        s.go();
        onChange();
      });
      li.appendChild(b);
      return li;
    }),
  );
}

/** Legend rows; a row with a `toggle` is a switch that calls it and then `onToggle`. */
function fillLegend(list, rows, onToggle) {
  list.replaceChildren(
    ...rows.map((r) => {
      const li = document.createElement('li');
      const row = document.createElement(r.toggle ? 'button' : 'div');
      row.style.setProperty('--c', r.color);
      row.innerHTML = `<span class="dot"></span><span>${r.label}<small>${r.note}</small></span><span class="value">${r.value}</span>`;
      if (r.toggle) {
        row.setAttribute('aria-pressed', String(r.on));
        row.title = r.on ? 'Hide these satellites' : 'Show these satellites';
        row.addEventListener('click', () => {
          r.toggle();
          onToggle();
        });
      }
      li.appendChild(row);
      return li;
    }),
  );
}

/** Overlay: body list, scenarios, info card, time and view controls, keyboard shortcuts. */
export function createUI({ clock, controller, world, orbits, labels, scale, scenarios, tours }) {
  // Panels: the list folds away under the date bar, the card down to its title; a tap on
  // the bar or the title does it. On a narrow screen (a phone) both start folded, and
  // picking from the list folds it again.
  const narrow = window.matchMedia('(max-width: 700px)');
  const isOpen = (panel) => !document.body.classList.contains(`${panel}-collapsed`);
  const setOpen = (panel, open) => {
    document.body.classList.toggle(`${panel}-collapsed`, !open);
    $(`toggle-${panel}`).setAttribute('aria-expanded', String(open));
  };
  const foldOnClick = (el, panel) =>
    el.addEventListener('click', (e) => {
      setOpen(panel, !isOpen(panel));
      e.target.closest('button')?.blur(); // so Space goes on pausing the clock
    });
  for (const panel of ['bodies', 'info']) setOpen(panel, !narrow.matches);
  foldOnClick($('topbar'), 'bodies');
  foldOnClick($('info').querySelector('.info-head'), 'info');
  const picked = () => {
    if (narrow.matches) setOpen('bodies', false);
  };

  // Body list: folds open by planet (bodyList.js).
  const nav = $('bodies');
  const bodyList = createBodyList(nav, {
    pick: (id) => {
      controller.focus(id);
      picked();
    },
  });

  // Scenarios: one can run at a time; its card replaces that of the body it plays around.
  const scenarioButtons = new Map();
  if (scenarios.list.length) {
    const heading = document.createElement('div');
    heading.className = 'nav-heading';
    heading.textContent = 'Scenarios';
    nav.appendChild(heading);
  }
  for (const s of scenarios.list) {
    const b = document.createElement('button');
    b.className = 'scenario';
    b.style.setProperty('--c', s.color);
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="dot"></span><span>${s.name}</span><span class="key">${s.hotkey ?? ''}</span>`;
    b.addEventListener('click', () => {
      pickScenario(s);
      b.blur();
      picked();
    });
    nav.appendChild(b);
    scenarioButtons.set(s.id, b);
  }
  /** Starts a scenario; returns to a running one if the view has wandered off; otherwise stops it. */
  function pickScenario(s) {
    if (scenarios.active === s && !showsCard(s, focusId)) controller.focus(s.anchor);
    else scenarios.toggle(s.id);
  }
  scenarios.onChange(() => {
    for (const [sid, b] of scenarioButtons) {
      const on = scenarios.active?.id === sid;
      const err = scenarios.errorFor(sid);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('failed', !!err);
      b.title = err ? `Could not start: ${err.message}` : '';
      if (err) console.warn(`Scenario "${sid}" failed to start`, err);
    }
    renderCard();
  });

  let focusId = null;
  const shownScenario = () => (scenarios.active && showsCard(scenarios.active, focusId) ? scenarios.active : null);

  let cardKey = null;
  function renderCard() {
    if (!focusId) return;
    const scenario = shownScenario();
    // A scenario's own object can take focus a moment before the scenario counts as running.
    if (!scenario && !BODY_BY_ID[focusId]) return;
    cardKey = scenario?.cardKey?.() ?? null;
    const card = scenario?.card() ?? bodyCard(BODY_BY_ID[focusId]);
    $('info').style.setProperty('--c', card.color);
    $('info-name').textContent = card.name;
    $('info-type').textContent = card.type;
    $('info-facts').innerHTML = dl(card.facts);
    $('info-tour').hidden = !scenario?.tour;
    if (scenario?.tour) $('info-tour-length').textContent = `${scenario.tour.minutes} minutes`;
    $('info-legend').hidden = !card.legend;
    fillLegend($('info-legend'), card.legend ?? [], renderCard);
    $('info-controls').hidden = !card.controls;
    fillControls($('info-controls'), card.controls ?? [], renderCard);
    $('info-steps').hidden = !card.steps;
    fillSteps($('info-steps'), card.steps ?? [], renderCard);
    $('info-desc').textContent = card.description;
    updateLive();
  }

  function setFocus(id) {
    focusId = id;
    bodyList.setFocus(id);
    renderCard();
  }

  const showLive = onChange((html) => { $('info-live').innerHTML = html; });
  function updateLive() {
    if (!focusId) return;
    const scenario = shownScenario();
    if (scenario) {
      // A scenario's card can change on its own (a milestone passes, the view changes).
      if (scenario.cardKey && scenario.cardKey() !== cardKey) {
        renderCard();
        return;
      }
      showLive(dl(scenario.liveRows()));
      return;
    }
    if (!BODY_BY_ID[focusId]) return;
    const here = world.trueHeliocentricKm(focusId);
    const rows = BODY_BY_ID[focusId].small ? smallMoonLiveRows(BODY_BY_ID[focusId]) : [];
    // The Moon's planet is Earth, which has its own rows below.
    const planet = planetOfMoon(BODY_BY_ID[focusId]);
    if (planet && planet.id !== 'earth') {
      rows.push([`From ${planet.name}`, formatKm(distance(here, world.trueHeliocentricKm(planet.id)))]);
    }
    if (focusId === 'enceladus') rows.push(['Jet strength', `${Math.round(100 * plumeActivity(clock.jd))}% of peak`]);
    if (focusId === 'triton') {
      const lit = geysersInDaylight(clock.jd);
      rows.push(['Geysers in daylight', lit.length ? lit.join(', ') : 'Neither, for now']);
    }
    // Otherwise a moon gone black looks like a fault.
    if (MOONS[focusId] && moonLight(focusId, clock.jd).sunlight < 0.5) {
      rows.push(['Sunlight now', `In ${planet.name}’s shadow`]);
    }
    if (focusId !== 'sun') {
      const d = distance(here, [0, 0, 0]);
      rows.push(['From Sun', formatDistance(d)]);
      rows.push(['Sunlight takes', formatLightTime(d)]);
    }
    if (focusId !== 'earth') {
      const d = distance(here, world.trueHeliocentricKm('earth'));
      rows.push(['From Earth', formatDistance(d)]);
      rows.push(['Light from Earth', formatLightTime(d)]);
    }
    showLive(dl(rows));
  }

  // Controls
  const click = (id, fn) =>
    $(id).addEventListener('click', (e) => {
      fn();
      e.currentTarget.blur();
    });
  click('info-tour', () => tours.play(shownScenario().tour));
  click('slower', () => clock.slower());
  click('faster', () => clock.faster());
  click('pause', () => clock.togglePause());
  click('now', () => clock.setNow());
  click('scale-viewable', () => scale.set(0));
  click('scale-true', () => scale.set(1));
  click('overview', () => controller.overview());
  const toggleLabels = () => labels.setVisible(!labels.visible);
  const toggleOrbits = () => orbits.setVisible(!orbits.visible);
  click('toggle-labels', toggleLabels);
  click('toggle-orbits', toggleOrbits);

  // Keyboard
  const planetKeys = new Map(BODIES.filter((b) => b.hotkey).map((b) => [b.hotkey, b.id]));
  const scenarioKeys = new Map(scenarios.list.filter((s) => s.hotkey).map((s) => [s.hotkey, s]));
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (planetKeys.has(k)) controller.focus(planetKeys.get(k));
    else if (scenarioKeys.has(k)) pickScenario(scenarioKeys.get(k));
    else if (k === '0') controller.overview();
    else if (k === ' ') clock.togglePause();
    else if (k === ',') clock.slower();
    else if (k === '.') clock.faster();
    else if (k === 't') scale.toggle();
    else if (k === 'l') toggleLabels();
    else if (k === 'o') toggleOrbits();
    else if (k === 'h') document.body.classList.toggle('ui-hidden');
    else if (k === 'z') document.body.classList.toggle('cinematic');
    else return;
    e.preventDefault();
  });

  // The usage hint fades after a while.
  setTimeout(() => $('hint').classList.add('gone'), 12000);

  // The bars, written to the page only when what they show changes.
  const show = {
    date: onChange((text) => { $('date').textContent = text; }),
    speed: onChange((text) => { $('speed').textContent = text; }),
    paused: onChange((paused) => {
      $('speed').classList.toggle('paused', paused);
      $('pause').classList.toggle('paused', paused);
      $('pause').setAttribute('aria-label', paused ? 'Play' : 'Pause');
    }),
    scaleTarget: onChange((target) => {
      $('scale-viewable').classList.toggle('active', target === 0);
      $('scale-true').classList.toggle('active', target === 1);
    }),
    scaleAnimating: onChange((animating) => $('scale-true').parentElement.classList.toggle('animating', animating)),
    labels: onChange((visible) => $('toggle-labels').setAttribute('aria-pressed', String(visible))),
    orbits: onChange((visible) => $('toggle-orbits').setAttribute('aria-pressed', String(visible))),
  };

  let lastLive = 0;
  function update() {
    show.date(formatDateTimeUTC(dateFromJd(clock.jd)));
    show.speed(clock.paused ? 'Paused' : speedLabel(clock.speed));
    show.paused(clock.paused);
    show.scaleTarget(scale.target);
    show.scaleAnimating(scale.animating);
    show.labels(labels.visible);
    show.orbits(orbits.visible);
    const now = performance.now();
    if (now - lastLive > 250) {
      lastLive = now;
      updateLive();
    }
  }

  return { update, setFocus };
}
