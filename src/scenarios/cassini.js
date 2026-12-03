import * as THREE from 'three';
import {
  createCassini, paceSpeed, milestones, milestoneSlow, currentMilestone, nextStop, HUYGENS_RELEASE_JD, SATURN_RADIUS_KM,
} from '../astro/cassini.js';
import { lookKeepingInView } from '../camera/framing.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { dateFromJd } from '../astro/time.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';

const ID = 'cassini';
const NAME = 'Cassini';
const COLOR = '#c9b8ff';
const MAGNIFY = 1000; // 6.8 m tall, its booms 22 m across; drawn a thousand times larger or it could not be seen
const NEAR_KM = { titan: 5e5, enceladus: 1e5 }; // show the distance to a moon within this range
// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5, turn: -0.2 },
  venus1: { body: 'venus', leadDays: 0, turn: -0.2 },
  venus2: { body: 'venus', leadDays: 0, turn: -0.2 },
  earth: { body: 'earth', leadDays: 0, turn: -0.2 },
  jupiter: { body: 'jupiter', leadDays: 0, turn: -0.2 },
  arrival: { body: 'saturn', leadDays: 0, turn: -0.35 },
  huygens: { body: 'titan', leadDays: 0, turn: -0.35 },
  plume: { body: 'enceladus', leadDays: 0, turn: -0.35 },
  smile: { body: 'saturn', leadDays: 0, turn: -0.35 },
  finale: { body: 'saturn', leadDays: 0, turn: -0.35 },
  end: { body: 'saturn', leadDays: 0, turn: -0.35 },
};
const FACING = { saturn: 'Saturn', earth: 'Earth', ahead: 'Ahead', next: 'Next stop' };

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Scenario: Cassini's flight from launch to its plunge into Saturn, along the
 * trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-cassini.mjs): four gravity assists on the way out, then
 * thirteen years and nearly three hundred orbits around Saturn, past Titan
 * and Enceladus, ending in dives between the rings and the planet. It can be
 * followed from outside or ridden in first person.
 */
export function createCassiniScenario({ scene, camera, world, clock, controller, labels, dataUrl = 'data/cassini.json', modelUrl = 'models/cassini' }) {
  let cassini = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let auto = false;
  let autoSpeed = 0;
  let facing = 'saturn';
  let facedTarget = null;
  let waitingForCamera = false;
  let cruiseEnd = 0; // the way out is drawn up to here
  let pathFrom = 0, pathTo = 0; // and in orbit, the stretch from here to here: the last loops and the next
  const saturnDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const lastSaturnDir = new THREE.Vector3();
  const swing = new THREE.Quaternion();

  const inOrbit = (jd) => jd > cassini.arrivalJd - 1;

  async function load() {
    const [data, model] = await Promise.all([
      fetch(dataUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${dataUrl}: HTTP ${r.status}`)))),
      loadSpacecraftModel(modelUrl),
    ]);
    cassini = createCassini(data);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    cruiseEnd = cassini.arrivalJd - 30;
    path = createFlightPath({ flight: cassini, color: COLOR, shows: (jd) => jd < cruiseEnd || (jd >= pathFrom && jd <= pathTo) });
    scene.add(path.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 4 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = cassini.positionKm(Math.min(jd, cassini.endJd), planets);
        return eclToScene(cassini.display(truePos, t, planets));
      },
      trueHeliocentricKm: () => truePos,
    });
    labels.add(ID, view);
  }

  function setVisible(on) {
    view.hidden = !on;
    view.group.visible = on;
    path.line.visible = on;
  }

  /** In orbit, the drawn path runs from the pass before last to the pass after next (on from the way out at first). */
  function setPathWindow(jd) {
    const p = cassini.events.periapses;
    const i = p.findIndex((x) => x.jd > jd); // the next pass, or -1 past the last
    pathFrom = i >= 0 && i < 2 ? cruiseEnd : p[(i < 0 ? p.length : i) - 2].jd;
    pathTo = i < 0 ? cassini.endJd : p[Math.min(i + 1, p.length - 1)].jd;
  }

  function pace() {
    const jd = clock.jd;
    autoSpeed = paceSpeed({
      nearest: cassini.nearest(jd, planetsNow ?? undefined),
      aroundSaturn: cassini.aroundSaturn(jd),
      angularRate: cassini.angularRateAroundSaturn(jd),
      moonFlybyDays: cassini.moonFlybyDays(jd),
      slowTo: milestoneSlow(list, jd),
    });
    clock.speed = autoSpeed;
  }

  /** Camera direction (from the spacecraft) that puts a body behind it, turned off to the left. */
  function backdropDir({ body, leadDays, turn }) {
    const jd = clock.jd + leadDays;
    const planets = heliocentricPositions(jd);
    const v = unit(eclToScene(sub(cassini.positionKm(jd, planets), planets[body])));
    const c = Math.cos(turn), s = Math.sin(turn);
    return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. The clock
   * waits for the camera to arrive. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    auto = true;
    pace();
    clock.paused = true;
    waitingForCamera = true;
    lastSaturnDir.set(0, 0, 0);
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(ID, backdrop ? { dir: backdropDir(backdrop) } : {});
  }

  /** Scene-frame direction of travel. */
  function aheadDir() {
    const step = 30 / 86400;
    const at = (jd) => eclToScene(cassini.displayKm(jd, world.t));
    return unit(sub(at(clock.jd + step), at(clock.jd - step)));
  }

  const stopBody = () => nextStop(cassini.events, clock.jd)?.body ?? 'saturn';

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', a body ('saturn', 'earth'), or 'next' (ahead, turned just
   * enough to keep the next stop in the picture).
   */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    const target = kind === 'next' ? stopBody() : kind;
    facedTarget = target;
    const toTarget = () => unit(sub(world.positionKm(target), world.positionKm(ID)));
    if (kind === 'next') return () => lookKeepingInView(aheadDir(), toTarget(), camera);
    return toTarget;
  }

  function setFacing(kind) {
    facing = kind;
    controller.setLook(lookDirFor(kind));
  }

  return {
    id: ID,
    name: NAME,
    hotkey: 'c',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!cassini) await load();
      list = milestones(cassini.events);
      setVisible(true);
      facing = 'saturn';
      jumpTo(cassini.launchJd, BACKDROP.launch);
    },

    stop() {
      setVisible(false);
      if (waitingForCamera) {
        waitingForCamera = false;
        clock.paused = false;
      }
      if (controller.focusId === ID) controller.focus('saturn');
    },

    update({ jd }) {
      if (waitingForCamera && !controller.isFlying()) {
        waitingForCamera = false;
        clock.paused = false;
      }
      // The clock paces itself until the user picks a speed; it stops at the end.
      if (auto && !clock.paused) {
        if (clock.speed !== autoSpeed) {
          auto = false;
        } else if (jd >= cassini.endJd) {
          clock.jd = cassini.endJd;
          clock.paused = true;
          auto = false;
        } else {
          pace();
        }
      }

      const flying = jd >= cassini.launchJd && jd <= cassini.endJd;
      view.hidden = !flying && jd > cassini.endJd; // burned up: no label
      view.setPartVisible('huygens', jd < HUYGENS_RELEASE_JD);
      // The dish faces Earth, as it did whenever Cassini sent data home.
      view.pointAt(world.views.get('earth').group.position.clone().sub(view.group.position));
      // In orbit, following from outside, the camera turns with the spacecraft
      // as it swings round Saturn, so the planet stays where it is in the picture.
      saturnDir.copy(world.views.get('saturn').group.position).sub(view.group.position).normalize();
      if (inOrbit(jd) && controller.focusId === ID && !controller.firstPerson && !controller.isFlying() && lastSaturnDir.lengthSq() > 0) {
        camera.position.applyQuaternion(swing.setFromUnitVectors(lastSaturnDir, saturnDir));
        camera.lookAt(0, 0, 0);
      }
      lastSaturnDir.copy(saturnDir);
      // Riding on board, the model would only be in the way; after the end there is none.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = jd <= cassini.endJd && !(controller.firstPerson && cameraKm < 2 * view.radiusKm);
      if (controller.firstPerson && facing === 'next' && stopBody() !== facedTarget) setFacing('next');

      setPathWindow(jd);
      path.draw(jd, world.t, controller.originKm, world.positionKm(ID));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, auto, inOrbit(clock.jd)].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const onBoard = controller.firstPerson;
      const controls = [
        {
          label: 'View',
          options: [
            { label: 'Follow', active: !onBoard, select: () => controller.setFirstPerson(false) },
            {
              label: 'On board',
              active: onBoard,
              select: () => {
                if (controller.focusId !== ID) controller.focus(ID, { instant: true });
                controller.setFirstPerson(true, { lookDir: lookDirFor(facing) });
              },
            },
          ],
        },
      ];
      if (onBoard) {
        controls.push({
          label: 'Facing',
          options: Object.entries(FACING).map(([kind, label]) => ({ label, active: facing === kind, select: () => setFacing(kind) })),
        });
      }
      controls.push({
        label: 'Clock',
        options: [
          {
            label: 'Auto pace',
            active: auto,
            select: () => {
              auto = !auto;
              if (auto) {
                clock.paused = false;
                pace();
              }
            },
          },
        ],
      });
      return {
        name: NAME,
        type: 'Saturn orbiter · NASA, ESA, ASI',
        color: COLOR,
        facts: [
          ['Launched', '15 Oct 1997 · Titan IVB'],
          ['Mass', '5,712 kg with fuel'],
          ['Dish', '4 m across'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: list.map((m) => ({
          id: m.id,
          label: m.label,
          note: formatDateUTC(dateFromJd(m.jd)),
          current: m === current,
          done: current !== null && m.jd < current.jd,
          go: () => jumpTo(m.jumpJd, BACKDROP[m.id]),
        })),
        description: current ? current.text : 'On the launch pad at Cape Canaveral, waiting for 15 October 1997.',
      };
    },

    liveRows() {
      const jd = Math.min(clock.jd, cassini.endJd);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const rows = [['Mission time', clock.jd >= cassini.launchJd ? formatElapsed(jd - cassini.launchJd) : 'Not yet launched']];
      if (inOrbit(jd)) {
        const dSaturn = len(sub(truePos, world.trueHeliocentricKm('saturn')));
        rows.push(dSaturn < 3 * SATURN_RADIUS_KM
          ? ['Above Saturn\'s clouds', formatKm(dSaturn - SATURN_RADIUS_KM)]
          : ['From Saturn', formatKm(dSaturn)]);
        rows.push(['Speed', `${cassini.speedAroundSaturnKmS(jd).toFixed(1)} km/s`]);
        rows.push(['Orbits of Saturn', String(cassini.orbits(jd))]);
        rows.push(['Titan flybys', String(cassini.flybys('titan', jd))]);
        for (const moon of ['titan', 'enceladus']) {
          const d = len(sub(truePos, world.trueHeliocentricKm(moon)));
          if (d < NEAR_KM[moon]) rows.push([`From ${BODY_BY_ID[moon].name}`, formatKm(d)]);
        }
      } else {
        const dSun = len(truePos);
        rows.push(['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`]);
        rows.push(['Speed', `${cassini.speedKmS(jd).toFixed(1)} km/s`]);
      }
      rows.push(['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`]);
      rows.push(['Signal takes', formatLightTime(dEarth)]);
      const next = nextStop(cassini.events, jd);
      if (next) rows.push(['Next stop', `${BODY_BY_ID[next.body].name} · ${formatCountdown(next.jd - jd)}`]);
      return rows;
    },
  };
}
