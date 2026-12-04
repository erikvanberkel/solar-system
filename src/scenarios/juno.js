import * as THREE from 'three';
import {
  createJuno, paceSpeed, milestones, nextStop, MOONS, JUPITER_RADIUS_KM,
} from '../astro/juno.js';
import { currentMilestone, milestoneSlow } from '../astro/flight.js';
import { lookKeepingInView } from '../camera/framing.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate } from '../astro/time.js';
import { len, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps, backdropDir, travelDir, orbitPathWindow,
} from './common.js';

const ID = 'juno';
const NAME = 'Juno';
const COLOR = '#9be38a';
const DATA_URL = 'data/juno.json';
const MODEL_URL = 'models/juno';
const MAGNIFY = 1000; // 20 m across its solar wings; drawn a thousand times larger or it could not be seen
const NEAR_MOON_KM = 2e5; // show the distance to a moon within this range
// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5, turn: -0.2 },
  earth: { body: 'earth', leadDays: 0, turn: -0.2 },
  arrival: { body: 'jupiter', leadDays: 0, turn: -0.35 },
  ganymede: { body: 'ganymede', leadDays: 0, turn: -0.35 },
  europa: { body: 'europa', leadDays: 0, turn: -0.35 },
  io1: { body: 'io', leadDays: 0, turn: -0.35 },
  io2: { body: 'io', leadDays: 0, turn: -0.35 },
  today: { body: 'jupiter', leadDays: 0, turn: -0.35 },
};
const FACING = [['jupiter', 'Jupiter'], ['earth', 'Earth'], ['ahead', 'Ahead'], ['next', 'Next stop']];

/**
 * Scenario: Juno's flight from launch to today, along the trajectory JPL
 * publishes (a bundled copy; refresh it with scripts/fetch-juno.mjs): out past
 * Mars and back for an Earth flyby, then years of long orbits over Jupiter's
 * poles, past Ganymede, Europa and Io. It can be followed from outside or
 * ridden in first person.
 */
export function createJunoScenario({ scene, camera, world, clock, controller, labels }) {
  let juno = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let facing = 'jupiter';
  let facedTarget = null;
  let cruiseEnd = 0; // the way out is drawn up to here
  let pathFrom = 0, pathTo = 0; // and in orbit, the stretch from here to here: the last loops and the next
  const jupiterDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const toEarth = new THREE.Vector3();
  // The clock paces itself until the user picks a speed; it stops on reaching today.
  const endJd = () => Math.min(jdFromDate(new Date()), juno.endJd);
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({
      nearest: juno.nearest(clock.jd, planetsNow ?? undefined),
      aroundJupiter: juno.aroundJupiter(clock.jd),
      angularRate: juno.angularRateAroundJupiter(clock.jd),
      moonFlybyDays: juno.moonFlybyDays(clock.jd),
      slowTo: milestoneSlow(list, clock.jd),
    }),
    endJd,
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id: ID });

  const inOrbit = (jd) => jd > juno.arrivalJd - 1;

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    juno = createJuno(data);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    cruiseEnd = juno.arrivalJd - 30;
    path = createFlightPath({ flight: juno, color: COLOR, shows: (jd) => jd < cruiseEnd || (jd >= pathFrom && jd <= pathTo) });
    scene.add(path.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 4 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = juno.positionKm(Math.min(jd, juno.endJd), planets);
        return eclToScene(juno.display(truePos, t, planets));
      },
      trueHeliocentricKm: () => truePos,
    });
    labels.add(ID, view);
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
    else controller.focus(ID, backdrop ? { dir: backdropDir(clock.jd, backdrop, juno.positionKm) } : {});
  }

  /** Scene-frame direction of travel. */
  const aheadDir = () => travelDir((jd) => juno.displayKm(jd, world.t), clock.jd);

  const stopBody = () => nextStop(juno.events, clock.jd)?.body ?? 'jupiter';

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', a body ('jupiter', 'earth'), or 'next' (ahead, turned just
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
    hotkey: 'j',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!juno) await load();
      list = milestones(juno, jdFromDate(new Date()));
      setCraftVisible(view, path.line, true);
      facing = 'jupiter';
      jumpTo(juno.launchJd, BACKDROP.launch);
    },

    stop() {
      setCraftVisible(view, path.line, false);
      hold.release();
      if (controller.focusId === ID) controller.focus('jupiter');
    },

    update({ jd }) {
      hold.update();
      autoPace.update(jd);

      // The dish faces Earth, as Juno's spin axis does.
      view.pointAt(toEarth.subVectors(world.views.get('earth').group.position, view.group.position));
      // In orbit, following from outside, the camera turns with the spacecraft
      // as it swings round Jupiter, so the planet stays where it is in the picture.
      jupiterDir.copy(world.views.get('jupiter').group.position).sub(view.group.position).normalize();
      swing.update(jupiterDir, inOrbit(jd));
      // Riding on board, the model would only be in the way.
      view.mesh.visible = !cameraAboard(view, camera, controller);
      if (controller.firstPerson && facing === 'next' && stopBody() !== facedTarget) setFacing('next');

      [pathFrom, pathTo] = orbitPathWindow(juno.events.perijoves, jd, cruiseEnd, juno.endJd);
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
        type: 'Jupiter orbiter · NASA / JPL, SwRI',
        color: COLOR,
        facts: [
          ['Launched', '5 Aug 2011 · Atlas V'],
          ['Mass', '3,625 kg with fuel'],
          ['Power', 'Sunlight, three 9 m wings'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
        description: current ? current.text : 'On the launch pad at Cape Canaveral, waiting for 5 August 2011.',
      };
    },

    liveRows() {
      const jd = Math.min(clock.jd, juno.endJd);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const rows = [['Mission time', clock.jd >= juno.launchJd ? formatElapsed(jd - juno.launchJd) : 'Not yet launched']];
      if (inOrbit(jd)) {
        const dJupiter = len(sub(truePos, world.trueHeliocentricKm('jupiter')));
        rows.push(dJupiter < 3 * JUPITER_RADIUS_KM
          ? ['Above Jupiter\'s clouds', formatKm(juno.aboveKm('jupiter', jd))]
          : ['From Jupiter', formatKm(dJupiter)]);
        rows.push(['Speed', `${juno.speedAroundJupiterKmS(jd).toFixed(1)} km/s`]);
        rows.push(['Orbits of Jupiter', String(juno.orbits(jd))]);
        for (const moon of MOONS) {
          const d = len(sub(truePos, world.trueHeliocentricKm(moon)));
          if (d < NEAR_MOON_KM) rows.push([`From ${BODY_BY_ID[moon].name}`, formatKm(d)]);
        }
      } else {
        const dSun = len(truePos);
        rows.push(['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`]);
        rows.push(['Speed', `${juno.speedKmS(jd).toFixed(1)} km/s`]);
      }
      rows.push(['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`]);
      rows.push(['Signal takes', formatLightTime(dEarth)]);
      const next = nextStop(juno.events, jd);
      if (next?.body === 'jupiter' && inOrbit(jd)) rows.push(['Next close pass', formatCountdown(next.jd - jd)]);
      else if (next) rows.push(['Next stop', `${BODY_BY_ID[next.body].name} · ${formatCountdown(next.jd - jd)}`]);
      if (jd > juno.events.flownUntil) rows.push(['Path', 'JPL\'s plan, not yet flown']);
      return rows;
    },
  };
}
