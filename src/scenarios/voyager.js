import * as THREE from 'three';
import { createVoyager, paceSpeed, milestones, nextStop } from '../astro/voyager.js';
import { currentMilestone } from '../astro/flight.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { len, sub } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { createVoyager1Tour } from '../tour/voyager1Tour.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatDistance, formatLightTime, formatDateUTC, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, addCraft, cameraAboard, setCraftVisible, craftControls,
  createFacing, createJump, missionTime, drawnFact, backdropDir, LEAVING_EARTH,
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
  tour: createVoyager1Tour,
};
const MODEL_URL = 'models/voyager1'; // the two were built alike, so they share a model
const MAGNIFY = 1000; // the 3.7 m dish is drawn 3.7 km across, or it could not be seen or rendered
const NEAR_PLANET_KM = 5e7; // show the distance to a planet within this range
// What to frame behind the spacecraft at a milestone (see backdropDir).
const BACKDROP = {
  launch: LEAVING_EARTH,
  jupiter: { body: 'jupiter' },
  saturn: { body: 'saturn' },
  uranus: { body: 'uranus' },
  neptune: { body: 'neptune' },
};

/**
 * Scenario: a Voyager's flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-voyager.mjs).
 * The spacecraft can be followed from outside or ridden in first person.
 * `mission` picks the spacecraft: Voyager 1 unless given. Its `tour`, if it has one, makes its guided tour.
 */
export function createVoyagerScenario({ scene, camera, world, clock, controller, labels, store, mission = VOYAGER_1 }) {
  const { id, name, color, dataUrl } = mission;
  let voyager = null;
  let craft = null;
  let list = [];
  const toEarth = new THREE.Vector3();
  // The clock paces itself (the speed buttons then set how fast); it stops on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({
      nearestKm: voyager.nearest(clock.jd, craft.planets).distanceKm,
      sunDistanceKm: len(craft.truePos),
      flybyAhead: nextStop(voyager.events, clock.jd) !== null,
    }),
    endJd: () => jdFromDate(new Date()),
    steps: () => list,
  });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(dataUrl), loadSpacecraftModel(MODEL_URL)]);
    voyager = createVoyager(data);
    craft = addCraft({ scene, world, labels }, { id, name, color, model, magnify: MAGNIFY, flight: voyager });
  }

  /** What "the next planet" is right now: the one ahead, or the Sun once the last is behind. */
  const planetAhead = () => nextStop(voyager.events, clock.jd)?.body ?? 'sun';
  // Kinds of view: 'ahead', 'earth', 'planet' (the next one, or the Sun) and 'next', which looks ahead once no planet is left.
  const facing = createFacing({ world, camera, clock, controller }, {
    id,
    flight: () => voyager,
    first: 'planet',
    targetOf: (kind) => (kind === 'earth' ? 'earth' : planetAhead()),
    settle: (kind) => (kind === 'next' && !nextStop(voyager.events, clock.jd) ? 'ahead' : kind),
  });
  const jumpTo = createJump({ world, clock, controller }, { id, flight: () => voyager, autoPace, facing });

  const tour = mission.tour?.({
    scene, world, store, clock, flight: () => voyager, craft: () => craft,
    /** From where the tour ended, the flight goes on as it was watched before. */
    end() {
      clock.jd = Math.max(clock.jd, voyager.launchJd);
      world.compute(clock.jd, world.t);
      const backdrop = BACKDROP[currentMilestone(list, clock.jd)?.id] ?? { body: 'earth' };
      controller.focus(id, { instant: true, dir: backdropDir(clock.jd, backdrop, voyager.positionKm) });
      if (!autoPace.on) return;
      autoPace.stop();
      autoPace.start(); // at its own pace, for the time it is now
    },
  }) ?? null;

  return {
    id,
    name,
    hotkey: mission.hotkey,
    color,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: id,
    /** Its guided tour (see createTourPlayer), if it has one. */
    tour,

    async start() {
      if (!voyager) await load();
      list = mission.milestones(voyager.events, jdFromDate(new Date()));
      setCraftVisible(craft.view, craft.path.line, true);
      facing.reset();
      jumpTo(voyager.launchJd, BACKDROP.launch);
    },

    stop() {
      autoPace.stop();
      setCraftVisible(craft.view, craft.path.line, false);
      if (controller.focusId === id) controller.focus('earth');
    },

    update({ jd, viewportWidthPx: widthPx, viewportHeightPx: heightPx }) {
      const { view, path } = craft;
      autoPace.update(jd);
      view.pointAt(toEarth.subVectors(world.views.get('earth').group.position, view.group.position));
      view.mesh.visible = !cameraAboard(view, camera, controller);
      facing.update();

      path.draw(jd, world.t, controller.originKm, world.positionKm(id), { camera, widthPx, heightPx });
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing.kind, planetAhead(), autoPace.key].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const ahead = planetAhead();
      const facings = () => [
        ['planet', ahead === 'sun' ? 'Sun' : BODY_BY_ID[ahead].name], ['earth', 'Earth'], ['ahead', 'Ahead'],
        ...(ahead === 'sun' ? [] : [['next', 'Next stop']]),
      ];
      return {
        name,
        type: 'Interplanetary probe · NASA/JPL',
        color,
        facts: [
          ['Launched', formatDateUTC(dateFromJd(voyager.launchJd))],
          ['Mass', '722 kg'],
          ['Dish', '3.7 m across'],
          drawnFact(MAGNIFY),
        ],
        controls: craftControls(controller, id, facing, facings, autoPace.control()),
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
        missionTime(jd, voyager.launchJd),
        ['From Sun', formatDistance(dSun)],
        ['From Earth', formatDistance(dEarth)],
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
