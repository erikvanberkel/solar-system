import * as THREE from 'three';
import {
  createCassini, paceSpeed, milestones, nextStop, HUYGENS_RELEASE_JD, SATURN_RADIUS_KM,
} from '../astro/cassini.js';
import { currentMilestone, milestoneSlow } from '../astro/flight.js';
import { lookKeepingInView } from '../camera/framing.js';
import { eclToScene } from '../astro/frames.js';
import { len, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps, backdropDir, travelDir,
} from './common.js';

const ID = 'cassini';
const NAME = 'Cassini';
const COLOR = '#c9b8ff';
const DATA_URL = 'data/cassini.json';
const MODEL_URL = 'models/cassini';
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
const FACING = [['saturn', 'Saturn'], ['earth', 'Earth'], ['ahead', 'Ahead'], ['next', 'Next stop']];

/**
 * Scenario: Cassini's flight from launch to its plunge into Saturn, along the
 * trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-cassini.mjs): four gravity assists on the way out, then
 * thirteen years and nearly three hundred orbits around Saturn, past Titan
 * and Enceladus, ending in dives between the rings and the planet. It can be
 * followed from outside or ridden in first person.
 */
export function createCassiniScenario({ scene, camera, world, clock, controller, labels }) {
  let cassini = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let facing = 'saturn';
  let facedTarget = null;
  let cruiseEnd = 0; // the way out is drawn up to here
  let pathFrom = 0, pathTo = 0; // and in orbit, the stretch from here to here: the last loops and the next
  const saturnDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const toEarth = new THREE.Vector3();
  // The clock paces itself until the user picks a speed; it stops at the end.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({
      nearest: cassini.nearest(clock.jd, planetsNow ?? undefined),
      aroundSaturn: cassini.aroundSaturn(clock.jd),
      angularRate: cassini.angularRateAroundSaturn(clock.jd),
      moonFlybyDays: cassini.moonFlybyDays(clock.jd),
      slowTo: milestoneSlow(list, clock.jd),
    }),
    endJd: () => cassini.endJd,
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id: ID });

  const inOrbit = (jd) => jd > cassini.arrivalJd - 1;

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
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

  /** In orbit, the drawn path runs from the pass before last to the pass after next (on from the way out at first). */
  function setPathWindow(jd) {
    const p = cassini.events.periapses;
    const i = p.findIndex((x) => x.jd > jd); // the next pass, or -1 past the last
    pathFrom = i >= 0 && i < 2 ? cruiseEnd : p[(i < 0 ? p.length : i) - 2].jd;
    pathTo = i < 0 ? cassini.endJd : p[Math.min(i + 1, p.length - 1)].jd;
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. The clock
   * waits for the camera to arrive. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    autoPace.start();
    hold.hold();
    swing.reset();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(ID, backdrop ? { dir: backdropDir(clock.jd, backdrop, cassini.positionKm) } : {});
  }

  /** Scene-frame direction of travel. */
  const aheadDir = () => travelDir((jd) => cassini.displayKm(jd, world.t), clock.jd);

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
      setCraftVisible(view, path.line, true);
      facing = 'saturn';
      jumpTo(cassini.launchJd, BACKDROP.launch);
    },

    stop() {
      setCraftVisible(view, path.line, false);
      hold.release();
      if (controller.focusId === ID) controller.focus('saturn');
    },

    update({ jd }) {
      hold.update();
      autoPace.update(jd);

      const flying = jd >= cassini.launchJd && jd <= cassini.endJd;
      view.hidden = !flying && jd > cassini.endJd; // burned up: no label
      view.setPartVisible('huygens', jd < HUYGENS_RELEASE_JD);
      // The dish faces Earth, as it did whenever Cassini sent data home.
      view.pointAt(toEarth.subVectors(world.views.get('earth').group.position, view.group.position));
      // In orbit, following from outside, the camera turns with the spacecraft
      // as it swings round Saturn, so the planet stays where it is in the picture.
      saturnDir.copy(world.views.get('saturn').group.position).sub(view.group.position).normalize();
      swing.update(saturnDir, inOrbit(jd));
      // Riding on board, the model would only be in the way; after the end there is none.
      view.mesh.visible = jd <= cassini.endJd && !cameraAboard(view, camera, controller);
      if (controller.firstPerson && facing === 'next' && stopBody() !== facedTarget) setFacing('next');

      setPathWindow(jd);
      path.draw(jd, world.t, controller.originKm, world.positionKm(ID));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, autoPace.on, inOrbit(clock.jd)].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, ID, () => lookDirFor(facing))];
      if (controller.firstPerson) controls.push(facingControl(FACING, facing, setFacing));
      controls.push(autoPace.control());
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
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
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
