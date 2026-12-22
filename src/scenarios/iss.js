import * as THREE from 'three';
import { createIss } from '../astro/iss.js';
import { dateFromJd } from '../astro/time.js';
import { cross, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createPathLine } from '../scene/pathLine.js';
import { formatKm, formatTimeUTC } from '../ui/format.js';
import { createCameraSwing, cameraAboard, setCraftVisible, viewControl, facingControl } from './common.js';

const ID = 'iss';
const NAME = 'ISS';
const COLOR = '#9ee7ff';
const DATA_URL = 'data/iss.json';
const MODEL_URL = 'models/iss';
const FAST = 60; // an orbit in about a minute and a half
const LEAD_S = 90; // a sunset or sunrise step lands this long before it
const WATCH_SPEED = 10; // and plays it at this speed
const ORBIT_POINTS = 240; // the drawn orbit: one revolution behind the station and one ahead
const FACING = [['down', 'Down'], ['ahead', 'Ahead'], ['sun', 'Sun']];

const sceneToEcl = ([x, y, z]) => [x, -z, y];
const clockTime = (jd) => formatTimeUTC(dateFromJd(jd));
const countdown = (days) => (days * 1440 < 1 ? `${Math.max(0, Math.round(days * 86400))} s` : `${Math.round(days * 1440)} min`);
const EARTHSHINE = 0.04; // what is left of the light in Earth's shadow
const latLon = ({ latDeg, lonDeg }) =>
  `${Math.abs(latDeg).toFixed(1)}° ${latDeg >= 0 ? 'N' : 'S'}, ${Math.abs(lonDeg).toFixed(1)}° ${lonDeg >= 0 ? 'E' : 'W'}`;

/**
 * Scenario: the International Space Station, where it is now (from a bundled
 * element set; refresh it with scripts/fetch-iss.mjs), drawn at its real size
 * a few hundred km above the real Earth: from outside, or from on board
 * looking down at the ground going by, ahead, or at the Sun. Steps jump to the
 * next orbital sunset or sunrise, sixteen of each a day.
 */
export function createIssScenario({ scene, camera, world, clock, controller, labels }) {
  let iss = null;
  let view = null;
  let orbitLine = null;
  let trackedOn = null;
  let geoKm = [0, 0, 0]; // from Earth's centre, scene frame
  let truePos = [0, 0, 0];
  let facing = 'down';
  let nextChange = null; // the next sunset or sunrise, kept until it has passed
  let baseColors = null;
  const down = new THREE.Vector3();
  const swing = createCameraSwing({ camera, controller, id: ID });
  const basis = new THREE.Matrix4();
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    iss = createIss(data);
    trackedOn = new Date(data.date);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: 1 });
    baseColors = view.mesh.material.map((m) => m.color.clone());
    orbitLine = createPathLine({ color: COLOR, capacity: ORBIT_POINTS + 1 });
    scene.add(orbitLine.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: view.radiusKm,
      frameDistanceKm: 4 * view.radiusKm,
      compute(jd, t, planets) {
        geoKm = iss.positionKm(jd);
        truePos = sceneToEcl(geoKm).map((c, k) => c + planets.earth[k]);
        const earth = world.positionKm('earth');
        return [0, 1, 2].map((k) => earth[k] + geoKm[k]);
      },
      trueHeliocentricKm: () => truePos,
      // In Earth's shadow it dims by its own sum (update, below), which knows its orbit's sunsets to the second.
      lightsItself: true,
    });
    labels.add(ID, view);
  }

  /** Scene-frame direction of flight. */
  function aheadDir() {
    const h = 1 / 86400;
    return unit(sub(iss.positionKm(clock.jd + h), iss.positionKm(clock.jd - h)));
  }
  const downDir = () => unit(geoKm.map((c) => -c));
  const sunDir = () => iss.sunDir(clock.jd);

  function lookDirFor(kind) {
    return { down: downDir, ahead: aheadDir, sun: sunDir }[kind];
  }

  function setFacing(kind) {
    facing = kind;
    controller.setLook(lookDirFor(kind));
  }

  function lightChange() {
    const until = nextChange && (nextChange.jd ?? nextChange.from + iss.periodMinutes / 1440);
    if (!nextChange || until <= clock.jd || nextChange.from > clock.jd) {
      nextChange = { ...iss.nextLightChange(clock.jd), from: clock.jd };
    }
    return nextChange.jd ? nextChange : null;
  }

  /** The next sunset or sunrise after now, of the given kind. */
  function nextOf(kind) {
    let jd = clock.jd;
    for (let k = 0; k < 3; k++) {
      const next = iss.nextLightChange(jd);
      if (!next) return null;
      if (next.kind === kind) return next;
      jd = next.jd + 1 / 86400;
    }
    return null;
  }

  /**
   * Jumps the clock, recomputes the world and brings the camera to the
   * station, from behind and above, off to one side: the station ahead,
   * Earth below with the horizon beyond. On board, the view stays on board.
   */
  function jumpTo(jd, speed) {
    clock.jd = jd;
    clock.speed = speed;
    clock.paused = false;
    world.compute(clock.jd, world.t);
    swing.reset();
    if (controller.firstPerson) return;
    const up = unit(geoKm);
    const ahead = aheadDir();
    const side = unit(cross(up, ahead));
    controller.focus(ID, { dir: unit([0, 1, 2].map((k) => 0.45 * up[k] - 0.8 * ahead[k] + 0.4 * side[k])) });
  }

  function goToLightChange(kind) {
    const next = nextOf(kind);
    if (next) jumpTo(next.jd - LEAD_S / 86400, WATCH_SPEED);
  }

  return {
    id: ID,
    name: NAME,
    hotkey: 'x',
    color: COLOR,
    /** The scenario's card shows while the station is in focus. */
    anchor: ID,

    async start() {
      if (!iss) await load();
      setCraftVisible(view, orbitLine.line, true);
      facing = 'down';
      clock.setNow();
      jumpTo(clock.jd, 1);
    },

    stop() {
      setCraftVisible(view, orbitLine.line, false);
      if (controller.focusId === ID) controller.focus('earth');
    },

    update({ jd }) {
      // Flying along its orbit, the module stack forward, the truss across, one side toward Earth.
      const toEarth = downDir();
      const ahead = aheadDir();
      ax.fromArray(toEarth);
      ay.fromArray(ahead);
      az.crossVectors(ax, ay);
      view.mesh.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
      // In Earth's shadow the station goes dark (the app's light comes from the Sun, past Earth).
      const light = EARTHSHINE + (1 - EARTHSHINE) * iss.sunlight(jd);
      view.mesh.material.forEach((m, i) => m.color.copy(baseColors[i]).multiplyScalar(light));

      // Following from outside, the camera turns with the station round Earth, so Earth stays put in the picture.
      down.fromArray(toEarth);
      swing.update(down);

      view.mesh.visible = !cameraAboard(view, camera, controller);

      // One orbit behind and one ahead, round the drawn Earth; on board it would start in the eye.
      orbitLine.line.visible = !view.hidden && !controller.firstPerson;
      const earth = world.positionKm('earth');
      const period = iss.periodMinutes / 1440;
      orbitLine.begin();
      for (let i = 0; i <= ORBIT_POINTS; i++) {
        const dt = (2 * i / ORBIT_POINTS - 1) * period;
        const p = i === ORBIT_POINTS / 2 ? geoKm : iss.positionKm(jd + dt);
        orbitLine.push([earth[0] + p[0], earth[1] + p[1], earth[2] + p[2]], controller.originKm, dt);
      }
      orbitLine.end();
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      const next = lightChange();
      return [controller.firstPerson, facing, clock.speed, next?.kind, next && clockTime(next.jd)].join('|');
    },

    card() {
      const controls = [viewControl(controller, ID, () => lookDirFor(facing))];
      if (controller.firstPerson) controls.push(facingControl(FACING, facing, setFacing));
      controls.push({
        label: 'Clock',
        options: [
          { label: 'Real time', active: clock.speed === 1, select: () => { clock.speed = 1; clock.paused = false; } },
          { label: 'Orbit a minute', active: clock.speed === FAST, select: () => { clock.speed = FAST; clock.paused = false; } },
        ],
      });
      const sunset = nextOf('sunset');
      const sunrise = nextOf('sunrise');
      return {
        name: 'International Space Station',
        type: 'Crewed station · NASA, Roscosmos, ESA, JAXA, CSA',
        color: COLOR,
        facts: [
          ['First module', '20 Nov 1998 · Zarya'],
          ['Crewed since', '2 Nov 2000'],
          ['Mass', '450,000 kg'],
          ['Size', '109 × 73 m'],
          ['Tracked on', trackedOn.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })],
        ],
        controls,
        steps: [
          { id: 'now', label: 'Now, in real time', note: 'where it is', current: false, go: () => { clock.setNow(); jumpTo(clock.jd, 1); } },
          { id: 'sunset', label: 'Next sunset', note: sunset ? `${clockTime(sunset.jd)} UTC` : 'none: in sunlight', current: false, go: () => goToLightChange('sunset') },
          { id: 'sunrise', label: 'Next sunrise', note: sunrise ? `${clockTime(sunrise.jd)} UTC` : 'none: in sunlight', current: false, go: () => goToLightChange('sunrise') },
        ],
        description: 'Built in orbit from 1998 by five space agencies and lived on without a break since November 2000, it is the largest thing people have put in space: a football pitch of solar arrays round a string of modules with the room of a six-bedroom house. It circles Earth every hour and a half at 7.7 km/s, about 420 km up, so its crew sees sixteen sunrises and sixteen sunsets a day. Drawn at its real size; the position comes from tracking data and is exact to some tens of km near the date it was tracked.',
      };
    },

    liveRows() {
      const jd = clock.jd;
      const next = lightChange();
      const dark = iss.inShadow(jd);
      const light = next
        ? `${dark ? 'Night' : 'Daylight'} · ${next.kind} in ${countdown(next.jd - jd)}`
        : 'Daylight all orbit';
      return [
        ['Over', latLon(iss.subpoint(jd))],
        ['Altitude', formatKm(iss.altitudeKm(jd))],
        ['Speed', `${iss.speedKmS(jd).toFixed(2)} km/s`],
        ['Light', light],
        ['Orbit', `${iss.periodMinutes.toFixed(1)} min · ${(1440 / iss.periodMinutes).toFixed(1)} a day`],
        ['Tracked', `${Math.abs(Math.round(jd - iss.epochJd))} days ${jd >= iss.epochJd ? 'ago' : 'ahead'}`],
      ];
    },
  };
}
