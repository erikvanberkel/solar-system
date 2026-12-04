import * as THREE from 'three';
import { createParker, paceSpeed, milestones, sunlightFactor, nextStop } from '../astro/parker.js';
import { currentMilestone } from '../astro/flight.js';
import { lookKeepingInView } from '../camera/framing.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate } from '../astro/time.js';
import { len, sub, unit } from '../astro/vec3.js';
import { mapNearPlanets } from '../scale.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { formatKm, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps, backdropDir, travelDir,
} from './common.js';

const ID = 'parker';
const NAME = 'Parker Solar Probe';
const COLOR = '#ff9a5c';
const DATA_URL = 'data/parker.json';
const MODEL_URL = 'models/parker';
const MAGNIFY = 1000; // the 2.3 m heat shield is drawn 2.3 km across, or it could not be seen or rendered
const NEAR_VENUS_KM = 5e6; // show the distance to Venus within this range
// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on. From then on the camera
// turns with the probe as it swings round the Sun (see update).
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5, turn: -0.2 },
  venus1: { body: 'venus', leadDays: 0, turn: -0.2 },
  venus7: { body: 'venus', leadDays: 0, turn: -0.2 },
  firstPass: { body: 'sun', leadDays: 0, turn: -0.35 },
  corona: { body: 'sun', leadDays: 0, turn: -0.35 },
  closest: { body: 'sun', leadDays: 0, turn: -0.35 },
  today: { body: 'sun', leadDays: 0, turn: -0.35 },
};
const FACING = [['sun', 'Sun'], ['earth', 'Earth'], ['ahead', 'Ahead'], ['next', 'Next stop']];
const STOP_NAMES = { venus: 'Venus', sun: 'Sun' };

/**
 * Scenario: Parker Solar Probe's flight from launch to today, along the
 * trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-parker.mjs): seven Venus flybys that pull its orbit ever
 * closer to the Sun, and the loops past the Sun they lead to. Its heat shield
 * always faces the Sun. It can be followed from outside or ridden in first person.
 */
export function createParkerScenario({ scene, camera, world, clock, controller, labels }) {
  let parker = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let facing = 'sun';
  let facedTarget = null;
  const sunDir = new THREE.Vector3(); // from the probe, scene frame
  // The clock paces itself until the user picks a speed; it stops on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({ angularRate: parker.angularRate(clock.jd), nearestKm: parker.nearest(clock.jd, planetsNow).distanceKm }),
    endJd: () => jdFromDate(new Date()),
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id: ID });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    parker = createParker(data);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    path = createFlightPath({ flight: parker, color: COLOR });
    scene.add(path.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 3 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = parker.positionKm(jd, planets);
        return eclToScene(mapNearPlanets(truePos, t, parker.anchors(planets)));
      },
      trueHeliocentricKm: () => truePos,
    });
    labels.add(ID, view);
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. The clock
   * waits for the camera to arrive: near the Sun the probe would otherwise
   * swing a long way round while it flies. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    autoPace.start();
    hold.hold();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(ID, backdrop ? { dir: backdropDir(clock.jd, backdrop, parker.positionKm) } : {});
  }

  /** Scene-frame direction of travel. */
  const aheadDir = () => travelDir((jd) => parker.displayKm(jd, world.t), clock.jd);

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', a body ('sun', 'earth'), or 'next' (ahead, turned just
   * enough to keep the next stop in the picture).
   */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    const target = kind === 'next' ? nextStop(parker.events, clock.jd).body : kind;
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
    hotkey: 'p',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!parker) await load();
      list = milestones(parker.events, jdFromDate(new Date()));
      setCraftVisible(view, path.line, true);
      facing = 'sun';
      jumpTo(parker.launchJd, BACKDROP.launch);
    },

    stop() {
      setCraftVisible(view, path.line, false);
      hold.release();
      if (controller.focusId === ID) controller.focus('earth');
    },

    update({ jd }) {
      hold.update();
      autoPace.update(jd);

      // The heat shield faces the Sun. Following from outside, the camera turns
      // with the probe as it swings round the Sun (half a turn in a few days
      // near its closest), so the Sun stays where it is in the picture.
      sunDir.copy(world.views.get('sun').group.position).sub(view.group.position).normalize();
      view.pointAt(sunDir);
      swing.update(sunDir);
      view.mesh.visible = !cameraAboard(view, camera, controller);
      // On to the next stop: turn to it smoothly rather than jump.
      if (controller.firstPerson && facing === 'next' && nextStop(parker.events, jd).body !== facedTarget) setFacing('next');

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, autoPace.on].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, ID, () => lookDirFor(facing))];
      if (controller.firstPerson) controls.push(facingControl(FACING, facing, setFacing));
      controls.push(autoPace.control());
      return {
        name: NAME,
        type: 'Solar probe · NASA / Johns Hopkins APL',
        color: COLOR,
        facts: [
          ['Launched', '12 Aug 2018 · Delta IV Heavy'],
          ['Mass', '685 kg'],
          ['Heat shield', '2.3 m · 11.4 cm thick'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
        description: current
          ? current.text
          : 'On the launch pad at Cape Canaveral, waiting for 12 August 2018.',
      };
    },

    liveRows() {
      const jd = clock.jd;
      const dSun = len(truePos);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const light = sunlightFactor(dSun);
      const rows = [
        ['Mission time', jd >= parker.launchJd ? formatElapsed(jd - parker.launchJd) : 'Not yet launched'],
        ['From Sun', formatKm(dSun)],
        ['Speed', `${parker.speedKmS(jd).toFixed(1)} km/s`],
        ['Sunlight', `${light < 10 ? light.toFixed(1) : Math.round(light)}× Earth's`],
        ['From Earth', formatKm(dEarth)],
        ['Signal takes', formatLightTime(dEarth)],
        ['Passes by the Sun', String(parker.passes(jd))],
      ];
      const venus = len(sub(truePos, world.trueHeliocentricKm('venus')));
      if (venus < NEAR_VENUS_KM) rows.push(['From Venus', formatKm(venus)]);
      const next = nextStop(parker.events, jd);
      rows.push(['Next stop', next.jd === null ? STOP_NAMES[next.body] : `${STOP_NAMES[next.body]} · ${formatCountdown(next.jd - jd)}`]);
      return rows;
    },
  };
}
