import { BODIES, BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatHours, formatDays, formatDateTimeUTC } from './format.js';
import { speedLabel, dateFromJd } from '../astro/time.js';

const $ = (id) => document.getElementById(id);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const num = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 4 }).replace('-', '−');

function factRows(body) {
  const f = body.facts;
  const rows = [
    ['Diameter', formatKm(2 * body.radiusKm)],
    ['Mass', `${num(f.massEarths)} Earth${f.massEarths === 1 ? '' : 's'}`],
    ['Gravity', `${f.gravity} m/s²`],
    ['Rotation', formatHours(f.rotationHours)],
  ];
  if (body.id === 'moon') rows.push(['Orbit', `${formatDays(f.orbitDays)} (around Earth)`]);
  else if (f.orbitDays > 0) rows.push(['Year', formatDays(f.orbitDays)]);
  rows.push(['Axial tilt', `${f.tiltDeg}°`]);
  if (body.id !== 'sun') rows.push(['Moons', num(f.moons)]);
  rows.push([body.id === 'sun' ? 'Surface' : 'Mean temp.', `${num(f.meanTempC)} °C`]);
  return rows;
}

const dl = (rows) => rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

/** Overlay: body list, info card, time and view controls, keyboard shortcuts. */
export function createUI({ clock, controller, world, orbits, labels, scale, toggleScale }) {
  // Body list
  const nav = $('bodies');
  const buttons = new Map();
  for (const body of BODIES) {
    const b = document.createElement('button');
    b.style.setProperty('--c', body.color);
    if (body.parent === 'earth') b.classList.add('child');
    b.innerHTML = `<span class="dot"></span><span>${body.name}</span><span class="key">${body.hotkey ?? ''}</span>`;
    b.addEventListener('click', () => {
      controller.focus(body.id);
      b.blur();
    });
    nav.appendChild(b);
    buttons.set(body.id, b);
  }

  let focusId = null;
  function setFocus(id) {
    focusId = id;
    for (const [bid, b] of buttons) b.classList.toggle('active', bid === id);
    const body = BODY_BY_ID[id];
    $('info').style.setProperty('--c', body.color);
    $('info-name').textContent = body.name;
    $('info-type').textContent = body.type;
    $('info-facts').innerHTML = dl(factRows(body));
    $('info-desc').textContent = body.description;
    updateLive();
  }

  function updateLive() {
    if (!focusId) return;
    const here = world.trueHeliocentricKm(focusId);
    const rows = [];
    if (focusId !== 'sun') {
      const d = distance(here, [0, 0, 0]);
      rows.push(['From Sun', `${formatKm(d)} · ${formatAu(d)}`]);
      rows.push(['Sunlight takes', formatLightTime(d)]);
    }
    if (focusId !== 'earth') {
      const d = distance(here, world.trueHeliocentricKm('earth'));
      rows.push(['From Earth', `${formatKm(d)} · ${formatAu(d)}`]);
      rows.push(['Light from Earth', formatLightTime(d)]);
    }
    $('info-live').innerHTML = dl(rows);
  }

  // Controls
  const click = (id, fn) =>
    $(id).addEventListener('click', (e) => {
      fn();
      e.currentTarget.blur();
    });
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
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (planetKeys.has(k)) controller.focus(planetKeys.get(k));
    else if (k === '0') controller.overview();
    else if (k === ' ') clock.togglePause();
    else if (k === ',') clock.slower();
    else if (k === '.') clock.faster();
    else if (k === 't') toggleScale();
    else if (k === 'l') toggleLabels();
    else if (k === 'o') toggleOrbits();
    else if (k === 'h') document.body.classList.toggle('ui-hidden');
    else return;
    e.preventDefault();
  });

  // The usage hint fades after a while.
  setTimeout(() => $('hint').classList.add('gone'), 12000);

  let lastLive = 0;
  function update() {
    $('date').textContent = formatDateTimeUTC(dateFromJd(clock.jd));
    $('speed').textContent = clock.paused ? 'Paused' : speedLabel(clock.speed);
    $('speed').classList.toggle('paused', clock.paused);
    $('pause').classList.toggle('paused', clock.paused);
    $('pause').setAttribute('aria-label', clock.paused ? 'Play' : 'Pause');
    $('scale-viewable').classList.toggle('active', scale.target === 0);
    $('scale-true').classList.toggle('active', scale.target === 1);
    $('scale-true').parentElement.classList.toggle('animating', scale.animating);
    $('toggle-labels').setAttribute('aria-pressed', String(labels.visible));
    $('toggle-orbits').setAttribute('aria-pressed', String(orbits.visible));
    const now = performance.now();
    if (now - lastLive > 250) {
      lastLive = now;
      updateLive();
    }
  }

  return { update, setFocus };
}
