import * as THREE from 'three';
import { createVoyager, paceSpeed, milestones, nextStop } from '../astro/voyager.js';
import { currentMilestone } from '../astro/flight.js';
import { lookKeepingInView } from '../camera/framing.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { len, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, addCraft, cameraAboard, setCraftVisible, viewControl, facingControl, backdropDir, travelDir,
} from './common.js';

/** What sets one Voyager's scenario apart from the other's (see voyager2.js). */
const VOYAGER_1 = {
  id: 'voyager1',
  name: 'Voyager 1',
  hotkey: 'v',
  color: '#ffd27d',
  dataUrl: 'data/voyager1.json',
  milestones,
  waiting: 'On the launch pad at Cape Canaveral, waiting for 5 September 1977.',
};
const MODEL_URL = 'models/voyager1'; // the two were built alike, so they share a model
const MAGNIFY = 1000; // the 3.7 m dish is drawn 3.7 km across, or it could not be seen or rendered
const NEAR_PLANET_KM = 5e7; // show the distance to a planet within this range
// What to frame behind the spacecraft at a milestone. Leaving Earth, its direction swings
// round fast for the first hours, so the camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  jupiter: { body: 'jupiter' },
  saturn: { body: 'saturn' },
  uranus: { body: 'uranus' },
  neptune: { body: 'neptune' },
};

/**
 * Scenario: a Voyager's flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-voyager.mjs).
 * The spacecraft can be followed from outside or ridden in first person.
 * `mission` picks the spacecraft: Voyager 1 unless given.
 */
export function createVoyagerScenario({ scene, camera, world, clock, controller, labels, mission = VOYAGER_1 }) {
  const { id, name, color, dataUrl } = mission;
  let voyager = null;
  let craft = null;
  let list = [];
  let facing = 'planet';
  let facedTarget = null;
  const toEarth = new THREE.Vector3();
  // The clock paces itself until the user picks a speed; it stops on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({
      nearestKm: voyager.nearest(clock.jd, craft.planets).distanceKm,
      sunDistanceKm: len(craft.truePos),
      flybyAhead: nextStop(voyager.events, clock.jd) !== null,
    }),
    endJd: () => jdFromDate(new Date()),
  });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(dataUrl), loadSpacecraftModel(MODEL_URL)]);
    voyager = createVoyager(data);
    craft = addCraft({ scene, world, labels }, { id, name, color, model, magnify: MAGNIFY, flight: voyager });
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. On board, the
   * view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    clock.paused = false;
    world.compute(clock.jd, world.t);
    autoPace.start();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(id, backdrop ? { dir: backdropDir(clock.jd, backdrop, voyager.positionKm) } : {});
  }

  /** What "the next planet" is right now: the one ahead, or the Sun once the last is behind. */
  function planetAhead() {
    return nextStop(voyager.events, clock.jd)?.body ?? 'sun';
  }

  /** Scene-frame direction of travel. */
  const aheadDir = () => travelDir((jd) => voyager.displayKm(jd, world.t), clock.jd);

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', 'earth', 'planet' (the next one, or the Sun), or 'next'
   * (ahead, turned just enough to keep the next planet in the picture).
   */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    const target = kind === 'earth' ? 'earth' : planetAhead();
    facedTarget = target;
    const toTarget = () => unit(sub(world.positionKm(target), world.positionKm(id)));
    if (kind === 'next') return () => lookKeepingInView(aheadDir(), toTarget(), camera);
    return toTarget;
  }

  /** Turns the first-person view; with no planet left ahead, the next-stop view looks ahead. */
  function setFacing(kind) {
    facing = kind === 'next' && !nextStop(voyager.events, clock.jd) ? 'ahead' : kind;
    controller.setLook(lookDirFor(facing));
  }

  return {
    id,
    name,
    hotkey: mission.hotkey,
    color,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: id,

    async start() {
      if (!voyager) await load();
      list = mission.milestones(voyager.events, jdFromDate(new Date()));
      setCraftVisible(craft.view, craft.path.line, true);
      facing = 'planet';
      jumpTo(voyager.launchJd, BACKDROP.launch);
    },

    stop() {
      setCraftVisible(craft.view, craft.path.line, false);
      if (controller.focusId === id) controller.focus('earth');
    },

    update({ jd }) {
      const { view, path } = craft;
      autoPace.update(jd);
      view.pointAt(toEarth.subVectors(world.views.get('earth').group.position, view.group.position));
      view.mesh.visible = !cameraAboard(view, camera, controller);
      if (controller.firstPerson && (facing === 'planet' || facing === 'next') && planetAhead() !== facedTarget) setFacing(facing);

      path.draw(jd, world.t, controller.originKm, world.positionKm(id));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, planetAhead(), autoPace.on].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const ahead = planetAhead();
      const controls = [
        viewControl(controller, id, () => {
          if (facing === 'next' && !nextStop(voyager.events, clock.jd)) facing = 'ahead';
          return lookDirFor(facing);
        }),
      ];
      if (controller.firstPerson) {
        const options = [['planet', ahead === 'sun' ? 'Sun' : BODY_BY_ID[ahead].name], ['earth', 'Earth'], ['ahead', 'Ahead']];
        if (ahead !== 'sun') options.push(['next', 'Next stop']);
        controls.push(facingControl(options, facing, setFacing));
      }
      controls.push(autoPace.control());
      return {
        name,
        type: 'Interplanetary probe · NASA/JPL',
        color,
        facts: [
          ['Launched', formatDateUTC(dateFromJd(voyager.launchJd))],
          ['Mass', '722 kg'],
          ['Dish', '3.7 m across'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: list.map((m) => ({
          id: m.id,
          label: m.label,
          note: formatDateUTC(dateFromJd(m.jd)),
          current: m === current,
          go: () => jumpTo(m.jumpJd, BACKDROP[m.id]),
        })),
        description: current ? current.text : mission.waiting,
      };
    },

    liveRows() {
      const { truePos } = craft;
      const jd = clock.jd;
      const dSun = len(truePos);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const rows = [
        ['Mission time', jd >= voyager.launchJd ? formatElapsed(jd - voyager.launchJd) : 'Not yet launched'],
        ['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`],
        ['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`],
        ['Signal takes', formatLightTime(dEarth)],
        ['Speed', `${voyager.speedKmS(jd).toFixed(1)} km/s`],
      ];
      const nearest = voyager.nearest(jd, craft.planets);
      if (nearest.id !== 'earth' && nearest.distanceKm < NEAR_PLANET_KM) {
        rows.push([`From ${BODY_BY_ID[nearest.id].name}`, formatKm(nearest.distanceKm)]);
      }
      const next = nextStop(voyager.events, jd);
      if (next) rows.push(['Next stop', `${BODY_BY_ID[next.body].name} · ${formatCountdown(next.jd - jd)}`]);
      return rows;
    },
  };
}
