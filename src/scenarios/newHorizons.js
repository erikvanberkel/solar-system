import * as THREE from 'three';
import { createNewHorizons, paceSpeed, milestones, nextStop } from '../astro/newHorizons.js';
import { currentMilestone } from '../astro/flight.js';
import { jdFromDate, jdFromUTC } from '../astro/time.js';
import { len, sub } from '../astro/vec3.js';
import { PLUTO_RADIUS_KM } from '../scale.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, addCraft, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps,
  createFacing, createJump, drawnFact, LEAVING_EARTH,
} from './common.js';

const ID = 'newhorizons';
const NAME = 'New Horizons';
const COLOR = '#f2a0c8';
const DATA_URL = 'data/new-horizons.json';
const MODEL_URL = 'models/new-horizons';
const MAGNIFY = 1000; // the 2.1 m dish is drawn 2.1 km across, or it could not be seen or rendered
const NEAR_KM = 5e7; // show the distance to Jupiter or Pluto within this range
const NEAR_CHARON_KM = 1e6;
const ABOVE_KM = 1e5; // show the height above Pluto within this range
const LIFTOFF_JD = jdFromUTC(2006, 0, 19, 19, 0); // JPL's track starts 51 minutes later
// What to frame behind the spacecraft at a milestone (see backdropDir).
const BACKDROP = {
  launch: LEAVING_EARTH,
  jupiter: { body: 'jupiter' },
  heart: { body: 'pluto' },
  pluto: { body: 'pluto' },
  charon: { body: 'charon' },
  behind: { body: 'pluto' },
};

/**
 * Scenario: New Horizons' flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-new-horizons.mjs):
 * past Jupiter, through the Pluto system in July 2015, on past Arrokoth and
 * out through the Kuiper Belt. It can be followed from outside or ridden in
 * first person.
 */
export function createNewHorizonsScenario({ scene, camera, world, clock, controller, labels }) {
  let nh = null;
  let craft = null;
  let list = [];
  const toEarth = new THREE.Vector3();
  // The clock paces itself (the speed buttons then set how fast); it stops on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({ nearestKm: nh.nearest(clock.jd, craft.planets).distanceKm, sunDistanceKm: len(craft.truePos) }),
    endJd: () => jdFromDate(new Date()),
    steps: () => list,
  });
  const hold = createCameraHold({ clock, controller });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    nh = createNewHorizons(data);
    craft = addCraft({ scene, world, labels }, { id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY, flight: nh });
  }

  /** Pluto is the last stop: past it, it stays there to look back on, but there is nothing left to keep in view ahead. */
  const pastLastStop = (jd) => jd > nh.events.pluto.jd;
  // Kinds of view: 'ahead', a body ('charon', 'earth'), 'stop' (the next stop: Jupiter, then Pluto,
  // which stays it to look back on) and 'next', which looks ahead past the last stop.
  const facing = createFacing({ world, camera, clock, controller }, {
    id: ID,
    flight: () => nh,
    first: 'stop',
    targetOf: (kind) => (kind === 'stop' || kind === 'next' ? nextStop(nh.events, clock.jd).body : kind),
    settle: (kind) => (kind === 'next' && pastLastStop(clock.jd) ? 'ahead' : kind),
  });
  // The clock waits for the camera to arrive: the flyby's moments are minutes apart.
  const jumpTo = createJump({ world, clock, controller }, { id: ID, flight: () => nh, autoPace, facing, hold });

  /** The next milestone after jd (today excluded), or null. */
  const nextMilestone = (jd) => list.find((m) => m.jd > jd && m.id !== 'today') ?? null;

  return {
    id: ID,
    name: NAME,
    hotkey: 'f', // for its flybys; Z is the cinematic view's
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!nh) await load();
      list = milestones(nh.events, jdFromDate(new Date()));
      setCraftVisible(craft.view, craft.path.line, true);
      facing.reset();
      jumpTo(nh.launchJd, BACKDROP.launch);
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

      // The dish faces Earth.
      view.pointAt(toEarth.subVectors(world.views.get('earth').group.position, view.group.position));
      view.mesh.visible = !cameraAboard(view, camera, controller);
      facing.update();

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID), { camera, widthPx, heightPx });
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing.kind, nextStop(nh.events, clock.jd).body, pastLastStop(clock.jd), autoPace.key].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, ID, facing.lookDir)];
      if (controller.firstPerson) {
        const stop = BODY_BY_ID[nextStop(nh.events, clock.jd).body].name;
        const options = [['stop', stop], ['charon', 'Charon'], ['earth', 'Earth'], ['ahead', 'Ahead']];
        if (!pastLastStop(clock.jd)) options.push(['next', 'Next stop']);
        controls.push(facingControl(options, facing.kind, facing.set));
      }
      controls.push(autoPace.control());
      return {
        name: NAME,
        type: 'Interplanetary probe · NASA / Johns Hopkins APL',
        color: COLOR,
        facts: [
          ['Launched', '19 Jan 2006 · Atlas V'],
          ['Mass', '478 kg'],
          ['Dish', '2.1 m across'],
          drawnFact(MAGNIFY),
        ],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
        description: current ? current.text : 'On the launch pad at Cape Canaveral, waiting for 19 January 2006.',
      };
    },

    liveRows() {
      const { truePos } = craft;
      const jd = clock.jd;
      const dSun = len(truePos);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const rows = [
        ['Mission time', jd >= LIFTOFF_JD ? formatElapsed(jd - LIFTOFF_JD) : 'Not yet launched'],
        ['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`],
        ['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`],
        ['Signal takes', formatLightTime(dEarth)],
        ['Speed', `${nh.speedKmS(jd).toFixed(1)} km/s`],
      ];
      const nearest = nh.nearest(jd, craft.planets);
      if (nearest.id === 'pluto' && nearest.distanceKm < ABOVE_KM) rows.push(['Above Pluto', formatKm(nearest.distanceKm - PLUTO_RADIUS_KM)]);
      else if (nearest.id !== 'earth' && nearest.distanceKm < NEAR_KM) rows.push([`From ${BODY_BY_ID[nearest.id].name}`, formatKm(nearest.distanceKm)]);
      const charon = len(sub(truePos, world.trueHeliocentricKm('charon')));
      if (charon < NEAR_CHARON_KM) rows.push(['From Charon', formatKm(charon)]);
      const next = nextMilestone(jd);
      if (next) rows.push(['Next', `${next.label} · ${formatCountdown(next.jd - jd)}`]);
      return rows;
    },
  };
}
