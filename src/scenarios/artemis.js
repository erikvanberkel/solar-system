import * as THREE from 'three';
import { createArtemis, milestones, paceSpeed, LAUNCH_JD, ORION_PATH_CARRIED } from '../astro/artemis.js';
import { milestoneSlow, currentMilestone } from '../astro/flight.js';
import { eclToScene } from '../astro/frames.js';
import { sub, unit } from '../astro/vec3.js';
import { mapHeliocentric, mapMoonHeliocentric } from '../scale.js';
import { fetchJson } from '../fetchFile.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatLightTime, formatElapsed, formatCountdown } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps, backdropDir, travelDir,
  drawnFact,
} from './common.js';

const ID = 'artemis1';
const NAME = 'Artemis I';
const COLOR = '#ff7b72';
const DATA_URL = 'data/artemis1.json';
const MODEL_URL = 'models/orion';
const MAGNIFY = 1000; // 19 m across its solar wings; drawn 19 km across so it can be seen at all
const MOON_RADIUS_KM = BODY_BY_ID.moon.radiusKm;
const NEAR_MOON_KM = 1e4; // show the height above the Moon within this range
// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.05, turn: -0.3 },
  flyby: { body: 'moon', turn: -0.3 },
  dro: { body: 'moon', turn: -0.3 },
  farthest: { body: 'earth', turn: -0.12 },
  leaveDro: { body: 'moon', turn: -0.3 },
  returnFlyby: { body: 'moon', turn: -0.3 },
  splashdown: { body: 'earth', turn: -0.3 },
};
const FACING = [['moon', 'Moon'], ['earth', 'Earth'], ['ahead', 'Ahead']];

/** Earth or the Moon as shown at scale t, heliocentric ecliptic km (as the world places them). */
const shownBodyKm = (body, t, planets) => (body === 'earth'
  ? mapHeliocentric(planets.earth, t)
  : mapMoonHeliocentric(planets.earth, planets.moon, t));

/**
 * Scenario: Orion's flight on Artemis I, the first flight of NASA's Moon
 * rocket, along the as-flown trajectory JPL publishes (a bundled copy;
 * refresh it with scripts/fetch-artemis.mjs): out past the Moon, half a lap
 * of a distant orbit round it, and home. It can be followed from outside or
 * ridden in first person.
 */
export function createArtemisScenario({ scene, camera, world, clock, controller, labels }) {
  let orion = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let facing = 'moon';
  let swingBody = null; // the body the following camera turns with
  const bodyDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const ahead = new THREE.Vector3();
  // The clock paces itself (the speed buttons then set how fast); it stops where the path ends.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed({
      fromEarthKm: orion.fromEarthKm(clock.jd, planetsNow),
      fromMoonKm: orion.fromMoonKm(clock.jd, planetsNow),
      slowTo: milestoneSlow(list, clock.jd),
    }),
    endJd: () => orion.endJd,
    steps: () => list,
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id: ID });

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadSpacecraftModel(MODEL_URL)]);
    orion = createArtemis(data);
    list = milestones(orion.events);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    path = createFlightPath({ flight: orion, color: COLOR, carried: ORION_PATH_CARRIED });
    scene.add(path.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 3 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = orion.positionKm(jd, planets);
        return eclToScene(orion.displayKm(jd, t, planets));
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
    swingBody = null;
    if (controller.firstPerson) setFacing(facing);
    else {
      const dir = backdrop && backdropDir(
        clock.jd, backdrop,
        (at, planets) => orion.displayKm(at, world.t, planets),
        (body, planets) => shownBodyKm(body, world.t, planets),
      );
      controller.focus(ID, dir ? { dir } : {});
    }
  }

  /** Scene-frame direction of travel, as drawn. */
  const aheadDir = () => travelDir((jd) => orion.displayKm(jd, world.t), clock.jd);

  /** A function giving the scene-frame direction the first-person view should face. */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    return () => unit(sub(world.positionKm(kind), world.positionKm(ID)));
  }

  function setFacing(kind) {
    facing = kind;
    controller.setLook(lookDirFor(kind));
  }

  /** The next milestone after jd, or null. */
  const nextMilestone = (jd) => list.find((m) => m.jd > jd) ?? null;

  return {
    id: ID,
    name: NAME,
    hotkey: 'a',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!orion) await load();
      setCraftVisible(view, path.line, true);
      facing = 'moon';
      jumpTo(orion.startJd, BACKDROP.launch);
    },

    stop() {
      autoPace.stop();
      setCraftVisible(view, path.line, false);
      hold.release();
      if (controller.focusId === ID) controller.focus('earth');
    },

    update({ jd, viewportWidthPx: widthPx, viewportHeightPx: heightPx }) {
      hold.update();
      autoPace.update(jd);

      // Nose along the path.
      const dir = aheadDir();
      view.pointAt(ahead.set(dir[0], dir[1], dir[2]));
      // Following from outside, the camera turns with the spacecraft round
      // whichever of Earth and the Moon is nearer, so that body stays where it
      // is in the picture as Orion swings past it.
      const near = orion.fromMoonKm(jd, planetsNow) < orion.fromEarthKm(jd, planetsNow) ? 'moon' : 'earth';
      bodyDir.copy(world.views.get(near).group.position).sub(view.group.position).normalize();
      if (near !== swingBody) swing.reset();
      swingBody = near;
      swing.update(bodyDir);
      view.mesh.visible = !cameraAboard(view, camera, controller);

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID), { camera, widthPx, heightPx });
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, autoPace.key].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, ID, () => lookDirFor(facing))];
      if (controller.firstPerson) controls.push(facingControl(FACING, facing, setFacing));
      controls.push(autoPace.control());
      return {
        name: NAME,
        type: 'Uncrewed test flight · NASA, with ESA',
        color: COLOR,
        facts: [
          ['Launched', '16 Nov 2022 · SLS'],
          ['Crew', 'None · three mannequins'],
          ['Orion', '5 m across · 19 m with its wings'],
          drawnFact(MAGNIFY),
        ],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, BACKDROP[m.id])),
        description: current ? current.text : list[0].text,
      };
    },

    liveRows() {
      const jd = clock.jd;
      const dEarth = orion.fromEarthKm(jd, planetsNow);
      const dMoon = orion.fromMoonKm(jd, planetsNow);
      const rows = [
        ['Mission time', formatElapsed(jd - LAUNCH_JD)],
        ['From Earth', formatKm(dEarth)],
        dMoon < NEAR_MOON_KM ? ['Above the Moon', formatKm(dMoon - MOON_RADIUS_KM)] : ['From the Moon', formatKm(dMoon)],
        ['Speed', `${orion.speedKmS(jd).toFixed(2)} km/s from Earth`],
        ['Signal takes', formatLightTime(dEarth)],
      ];
      const next = nextMilestone(jd);
      rows.push(['Next', next ? `${next.label} · ${formatCountdown(next.jd - jd)}` : 'Entry, then splashdown at 17:40 UTC']);
      return rows;
    },
  };
}
