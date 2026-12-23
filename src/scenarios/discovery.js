import {
  STEPS, STS31, attitudeAt, discoveryKm, entryAt, hubbleKm, orbit1990, orbitAxes, overGround, paceAt, stepAt, storyAt,
} from '../astro/sts31.js';
import { createIss, geodetic } from '../astro/iss.js';
import { dateFromJd, jdFromDate, jdFromUTC } from '../astro/time.js';
import { cross, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { SHUTTLE_ASCENT } from '../astro/shuttleAscent.js';
import { createDiscoveryTour } from '../tour/discoveryTour.js';
import { createDiscoveryAndHubble } from '../scene/discovery.js';
import { loadShuttleModels } from '../scene/shuttleModel.js';
import { overlaysShown } from '../scene/overlay.js';
import { createPathLine } from '../scene/pathLine.js';
import { formatDateUTC, formatKm, formatTimeUTC } from '../ui/format.js';
import { createAutoPace, createCameraSwing, cameraAboard, craftControls, missionTime } from './common.js';

const ID = 'discovery';
const COLOR = '#8fd0ff';
const HUBBLE_URL = 'data/hubble.json';
const LINE_POINTS = 240; // the drawn orbit: a lap behind and a lap ahead
const TODAY_SPEED = 60;
const CLIMBED_JD = STS31.liftoff + SHUTTLE_ASCENT.end / 86400; // until then only the guided tour shows it, with its tank
// Hubble's orbit is known for April 1990 and for today; the years between are drawn as whichever is nearer.
const NEARER_TODAY_JD = jdFromUTC(2008, 8, 1);
const FACING = [['down', 'Down'], ['ahead', 'Ahead'], ['bay', 'Cargo bay']];
/** Where the camera goes at each step: to the right of Discovery, toward its nose, and out of its cargo bay. */
const VIEWS = {
  orbit: [0.62, -0.7, 0.42], doors: [0.5, 0.45, 0.8], lift: [0.75, 0.5, 0.5], wings: [0.8, 0.45, 0.42], release: [0.7, 0.62, 0.36], home: [-0.7, 0.45, 0.4],
};
const FILL = 0.12; // a little light on the shaded side

const sceneToEcl = ([x, y, z]) => [x, -z, y];
/** "24 Apr 13:21": all of it was in 1990. */
const shortDate = (jd) => `${formatDateUTC(dateFromJd(jd)).slice(0, -5)} ${formatTimeUTC(dateFromJd(jd))}`;
const latLon = ({ latDeg, lonDeg }) =>
  `${Math.abs(latDeg).toFixed(1)}° ${latDeg >= 0 ? 'N' : 'S'}, ${Math.abs(lonDeg).toFixed(1)}° ${lonDeg >= 0 ? 'E' : 'W'}`;

/**
 * Scenario: STS-31, April 1990: Discovery takes the Hubble Space Telescope into
 * orbit, lets it go and comes home (see astro/sts31.js), both drawn at their
 * real size a few hundred km above the real Earth; and Hubble where it is today
 * (from a bundled element set; refresh it with scripts/fetch-hubble.mjs).
 */
export function createDiscoveryScenario({ scene, camera, world, store, clock, controller, labels }) {
  let craft = null; // { discovery, hubble, fill }
  let today = null; // Hubble's orbit now
  let trackedOn = null;
  const lines = {};
  const km = { discovery: [0, 0, 0], hubble: [0, 0, 0] }; // from Earth's centre, scene axes
  let facing = 'down';
  const swings = { discovery: createCameraSwing({ camera, controller, id: 'discovery' }), hubble: createCameraSwing({ camera, controller, id: 'hubble' }) };

  const isToday = (jd) => jd >= NEARER_TODAY_JD;
  const hubbleAtKm = (jd) => (isToday(jd) ? today.positionKm(jd) : hubbleKm(jd));
  const placeAt = { discovery: discoveryKm, hubble: hubbleAtKm };
  const inFocus = () => (controller.focusId === 'hubble' ? 'hubble' : 'discovery');

  const autoPace = createAutoPace({
    clock,
    speed: () => (isToday(clock.jd) ? TODAY_SPEED : paceAt(clock.jd)),
    endJd: () => (isToday(clock.jd) ? Infinity : STS31.landed),
  });

  function addToWorld(id) {
    const view = craft[id];
    let trueKm = [0, 0, 0];
    world.addObject({
      id,
      view,
      radiusKm: view.radiusKm,
      frameDistanceKm: 3.4 * view.radiusKm,
      compute(jd, t, planets) {
        km[id] = placeAt[id](jd);
        trueKm = sceneToEcl(km[id]).map((c, k) => c + planets.earth[k]);
        const earth = world.positionKm('earth');
        return [0, 1, 2].map((k) => earth[k] + km[id][k]);
      },
      trueHeliocentricKm: () => trueKm,
    });
    labels.add(id, view);
    lines[id] = createPathLine({ color: view.body.color, capacity: LINE_POINTS + 1 });
    scene.add(lines[id].line);
  }

  async function load() {
    const [models, data] = await Promise.all([loadShuttleModels(), fetchJson(HUBBLE_URL)]);
    today = createIss(data);
    trackedOn = new Date(data.date);
    craft = createDiscoveryAndHubble(models);
    craft.fill.value = FILL;
    addToWorld('discovery');
    addToWorld('hubble');
  }

  /** What there is to see at jd: Discovery from its orbit to its landing, Hubble by itself once it is let go. */
  function setVisible(jd, running = true) {
    const on = { discovery: running && jd >= CLIMBED_JD && jd <= STS31.landed + 0.02, hubble: running && jd >= STS31.released };
    for (const id of ['discovery', 'hubble']) {
      craft[id].hidden = !on[id];
      craft[id].group.visible = on[id];
      lines[id].line.visible = on[id];
    }
  }

  const aheadDir = () => {
    const at = placeAt[inFocus()], h = 1 / 86400;
    return unit(sub(at(clock.jd + h), at(clock.jd - h)));
  };
  const downDir = () => unit(km[inFocus()].map((c) => -c));
  const lookDirFor = (kind) => ({ down: downDir, ahead: aheadDir, bay: () => attitudeAt(clock.jd).z })[kind];

  /** `keepClock`: paused or not, and as fast as it was. */
  function goTo(jd, id, dir, { instant = false, keepClock = false } = {}) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    if (!keepClock) {
      clock.paused = false;
      autoPace.start();
    }
    swings[id].reset();
    if (!controller.firstPerson || controller.focusId !== id) controller.focus(id, { dir, instant });
  }
  function goToStep({ id, jd }, options) {
    // On its way home it turns over and back: seen from above all the way down.
    const { x, y, z } = id === 'home' ? orbitAxes(jd) : attitudeAt(jd), [right, nose, bay] = VIEWS[id];
    goTo(jd, 'discovery', unit([0, 1, 2].map((k) => right * x[k] + nose * y[k] + bay * z[k])), options);
  }
  function goToToday(options) {
    const jd = jdFromDate(new Date());
    // From the side the Sun is on, a little above it.
    const up = unit(today.positionKm(jd)), sun = today.sunDir(jd), side = unit(cross(sun, up)), sunward = cross(up, side);
    goTo(jd, 'hubble', unit([0, 1, 2].map((k) => 0.4 * up[k] + 0.75 * sunward[k] + 0.55 * side[k])), options);
  }

  /** The laps behind and ahead; on its way down, over the ground as it lies now. */
  function drawLine(id, jd) {
    const line = lines[id];
    if (!line.line.visible) return;
    const earth = world.positionKm('earth'), at = placeAt[id];
    const falling = id === 'discovery' && jd > STS31.fallHome;
    const lap = (isToday(jd) ? today : orbit1990).periodMinutes / 1440;
    line.begin();
    for (let i = 0; i <= LINE_POINTS; i++) {
      const dt = (2 * i / LINE_POINTS - 1) * lap;
      if (id === 'hubble' && !isToday(jd) && jd + dt < STS31.released) continue;
      if (id === 'discovery' && jd + dt > STS31.landed) break;
      const p = i === LINE_POINTS / 2 ? km[id] : falling ? overGround(at(jd + dt), jd + dt, jd) : at(jd + dt);
      line.push([earth[0] + p[0], earth[1] + p[1], earth[2] + p[2]], controller.originKm, dt);
    }
    line.end();
  }

  const tour = createDiscoveryTour({
    scene, camera, world, store, craft: () => craft, today: () => today,
    /** From where the tour ended: the step of the flight it had come to, or today. */
    end() {
      const { jd } = clock, how = { instant: true, keepClock: true };
      if (jd > STS31.landed) goToToday(how);
      else goToStep(stepAt(jd) ?? STEPS[0], how);
    },
  });

  return {
    id: ID,
    name: 'Discovery and Hubble',
    hotkey: 'd',
    color: COLOR,
    /** The scenario's card shows while Discovery is in focus, or Hubble. */
    anchor: ID,
    ownObjects: ['hubble'],
    /** Its guided tour (see createTourPlayer). */
    tour,

    async start() {
      if (!craft) await load();
      facing = 'down';
      setVisible(STS31.inOrbit);
      goToStep(STEPS[0]);
    },

    stop() {
      autoPace.stop();
      setVisible(clock.jd, false);
      if (['discovery', 'hubble'].includes(controller.focusId)) controller.focus('earth');
    },

    update({ jd }) {
      autoPace.update(jd);
      setVisible(jd);
      for (const id of ['discovery', 'hubble']) {
        // Following from outside, the camera turns with the craft round Earth, so Earth stays put in the picture.
        swings[id].update(world.views.get('earth').group.position.clone().sub(craft[id].group.position).normalize());
        craft[id].craft.visible = !cameraAboard(craft[id], camera, controller);
        lines[id].line.visible &&= !controller.firstPerson && overlaysShown(camera);
        drawLine(id, jd);
      }
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [isToday(clock.jd) ? 'today' : storyAt(clock.jd).id, controller.firstPerson, facing, autoPace.key].join('|');
    },

    card() {
      const now = isToday(clock.jd), current = now ? null : storyAt(clock.jd);
      const setFacing = (kind) => { facing = kind; controller.setLook(lookDirFor(kind)); };
      return {
        name: 'Discovery and Hubble',
        type: 'Space shuttle mission STS-31 · NASA',
        color: COLOR,
        facts: [
          ['Launched', formatDateUTC(dateFromJd(STS31.liftoff))],
          ['Discovery', '37 m long, wings 24 m across'],
          ['Hubble', '13.2 m long, 11 tonnes'],
          ['Its mirror', '2.4 m across'],
          ['Tracked', formatDateUTC(trackedOn)],
        ],
        controls: craftControls(controller, inFocus(), { kind: facing, set: setFacing, lookDir: () => lookDirFor(facing) }, () => FACING, autoPace.control()),
        steps: [
          ...STEPS.map((s) => ({ id: s.id, label: s.label, note: shortDate(s.jd), current: s === current, go: () => goToStep(s) })),
          { id: 'today', label: 'Hubble today', note: 'where it is', current: now, go: () => goToToday() },
        ],
        description: now
          ? 'Hubble is still at work. Its mirror turned out to be ground slightly wrong, and its first pictures were blurred; in December 1993 astronauts gave it corrective optics, and shuttles came back four more times to repair and renew it, the last in 2009. The thin air slows it all the while, and it flies some 140 km lower now than where Discovery left it; without help it is expected to fall in the 2030s. Drawn at its real size; its place comes from tracking data and is exact near the date it was tracked.'
          : current.text,
      };
    },

    liveRows() {
      const jd = clock.jd, id = inFocus();
      const mission = missionTime(jd, STS31.liftoff, STS31.landed), utc = ['UTC', formatTimeUTC(dateFromJd(jd))];
      if (jd < CLIMBED_JD) return [mission, utc];
      const { latDeg, lonDeg, heightKm } = geodetic(km[id], jd);
      const orbit = isToday(jd) ? today : orbit1990;
      const rows = [
        isToday(jd) ? ['In space for', `${((jd - STS31.liftoff) / 365.25).toFixed(1)} years`] : mission,
        ['Over', latLon({ latDeg, lonDeg })],
        ['Altitude', formatKm(heightKm)],
      ];
      if (id === 'discovery' && jd > STS31.airMet) {
        const { speedKmS, toGoKm } = entryAt(jd);
        rows.push(['Speed', `${(speedKmS * 3600).toLocaleString('en-US', { maximumFractionDigits: 0 })} km/h`], ['To the runway', formatKm(toGoKm)]);
      } else {
        rows.push(['Speed', `${orbit.speedKmS(jd).toFixed(2)} km/s`], ['Light', orbit.inShadow(jd) ? 'Night' : 'Daylight']);
      }
      if (!isToday(jd) && jd < STS31.landed) rows.push(utc);
      return rows;
    },
  };
}
