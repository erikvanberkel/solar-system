import * as THREE from 'three';
import { createParker, paceSpeed, milestones, sunlightFactor, nextStop } from '../astro/parker.js';
import { currentMilestone } from '../astro/flight.js';
import { jdFromDate } from '../astro/time.js';
import { len, sub } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { formatKm, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, addCraft, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps,
  createFacing, createJump, drawnFact, LEAVING_EARTH,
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
// After launch the camera turns with the probe as it swings round the Sun (see update).
const BACKDROP = {
  launch: LEAVING_EARTH,
  venus1: { body: 'venus' },
  venus7: { body: 'venus' },
  firstPass: { body: 'sun', turn: -0.35 },
  corona: { body: 'sun', turn: -0.35 },
  closest: { body: 'sun', turn: -0.35 },
  today: { body: 'sun', turn: -0.35 },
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
  let craft = null;
  let list = [];
  const sunDir = new THREE.Vector3(); // from the probe, scene frame
  // The clock paces itself (the speed buttons then set how fast); it stops on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({ angularRate: parker.angularRate(clock.jd), nearestKm: parker.nearest(clock.jd, craft.planets).distanceKm }),
    endJd: () => jdFromDate(new Date()),
    steps: () => list,
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id: ID });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    parker = createParker(data);
    craft = addCraft({ scene, world, labels }, {
      id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY, flight: parker, frameRadii: 3,
    });
  }

  const facing = createFacing({ world, camera, clock, controller }, {
    id: ID,
    flight: () => parker,
    first: 'sun',
    targetOf: (kind) => (kind === 'next' ? nextStop(parker.events, clock.jd).body : kind),
  });
  // The clock waits for the camera to arrive: near the Sun the probe would otherwise swing a long way round while it flies.
  const jumpTo = createJump({ world, clock, controller }, { id: ID, flight: () => parker, autoPace, facing, hold });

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
      setCraftVisible(craft.view, craft.path.line, true);
      facing.reset();
      jumpTo(parker.launchJd, BACKDROP.launch);
    },

    stop() {
      autoPace.stop();
      setCraftVisible(craft.view, craft.path.line, false);
      hold.release();
      if (controller.focusId === ID) controller.focus('earth');
    },

    update({ jd, viewportWidthPx: widthPx, viewportHeightPx: heightPx }) {
      const { view, path } = craft;
      hold.update();
      autoPace.update(jd);

      // The heat shield faces the Sun. Following from outside, the camera turns
      // with the probe as it swings round the Sun (half a turn in a few days
      // near its closest), so the Sun stays where it is in the picture.
      sunDir.copy(world.views.get('sun').group.position).sub(view.group.position).normalize();
      view.pointAt(sunDir);
      swing.update(sunDir);
      view.mesh.visible = !cameraAboard(view, camera, controller);
      facing.update();

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID), { camera, widthPx, heightPx });
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing.kind, autoPace.key].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, ID, facing.lookDir)];
      if (controller.firstPerson) controls.push(facingControl(FACING, facing.kind, facing.set));
      controls.push(autoPace.control());
      return {
        name: NAME,
        type: 'Solar probe · NASA / Johns Hopkins APL',
        color: COLOR,
        facts: [
          ['Launched', '12 Aug 2018 · Delta IV Heavy'],
          ['Mass', '685 kg'],
          ['Heat shield', '2.3 m · 11.4 cm thick'],
          drawnFact(MAGNIFY),
        ],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
        description: current
          ? current.text
          : 'On the launch pad at Cape Canaveral, waiting for 12 August 2018.',
      };
    },

    liveRows() {
      const { truePos } = craft;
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
