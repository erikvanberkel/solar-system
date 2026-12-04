import * as THREE from 'three';
import { currentMilestone, milestoneSlow } from '../astro/flight.js';
import { lookKeepingInView } from '../camera/framing.js';
import { jdFromDate } from '../astro/time.js';
import { len, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { smoothstep } from '../scale.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatCountdown, formatThousands } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, createCameraSwing, addCraft, cameraAboard, setCraftVisible,
  viewControl, facingControl, milestoneSteps, backdropDir, travelDir, orbitPathWindow,
} from './common.js';

/**
 * Scenario: the flight of a spacecraft that went into orbit round a planet,
 * from launch to its end (or to today, if that comes first), along the
 * trajectory JPL publishes: the way out, then years of orbits, past the
 * planet's moons if it has any. It can be followed from outside or ridden in first person.
 * `mission` is what sets one orbiter apart from another (see cassini.js,
 * juno.js and messenger.js):
 * - id, name, hotkey, color, dataUrl, modelUrl, and magnify, how many times
 *   larger than life it is drawn;
 * - planet, the one it orbits, and nearMoonKm, { [moon]: km }: the range
 *   within which the distance to each of its moons is shown;
 * - type, facts and waiting: the card's heading, its facts, and its text
 *   before launch;
 * - backdrop: what to frame behind the spacecraft at each milestone, by its
 *   id (see backdropDir);
 * - create(data), the flight (see createOrbiter), which also gives `passes`
 *   and `orbits(jd)`; paceSpeed (see orbiterPace); milestones(flight, nowJd);
 *   nextStop(events, jd);
 * - aboveKm(flight, jd, fromCentreKm): its height above the planet's clouds,
 *   or above its `ground` if the mission names one ('surface', for a planet
 *   that has no clouds);
 * - faces: the body its model's +Y axis is kept toward: 'earth' unless given
 *   (a dish), or 'sun' (a sunshade);
 * - lost: true if the flight ends with the spacecraft destroyed, after which
 *   it and its label are gone;
 * - loopsFollowPlanet: true to draw its loops moved along with the planet, for
 *   a planet that moves many times the width of the orbit in one turn (see
 *   createFlightPath's `carried`); the way there joins them smoothly;
 * - passesAreStops: true if nextStop gives each pass closest to the planet,
 *   which is then announced as a close pass and not as a stop at the planet;
 * - orbitRows(flight, jd), if given: more rows to show while in orbit;
 * - eachFrame(view, flight, jd), if given: what else to do to its model each frame.
 * Where the data has `events.flownUntil`, the path beyond it is marked as planned.
 */
export function createOrbiterScenario({ scene, camera, world, clock, controller, labels }, mission) {
  const { id, name, color, planet } = mission;
  const planetName = BODY_BY_ID[planet].name;
  const planetRadiusKm = BODY_BY_ID[planet].equatorialRadiusKm;
  const facings = [[planet, planetName], ['earth', 'Earth'], ['ahead', 'Ahead'], ['next', 'Next stop']];
  let flight = null;
  let craft = null;
  let list = [];
  let facing = planet;
  let facedTarget = null;
  let cruiseEnd = 0; // the way out is drawn up to here
  let pathFrom = 0, pathTo = 0; // and in orbit, the stretch from here to here: the last loops and the next
  const planetDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const toFaced = new THREE.Vector3();
  // The clock paces itself until the user picks a speed; it stops at the end of the flight, or on reaching today.
  const autoPace = createAutoPace({
    clock,
    speed: () => mission.paceSpeed({
      nearest: flight.nearest(clock.jd, craft.planets),
      orbiting: flight.orbit.reached(clock.jd),
      angularRate: flight.orbit.angularRate(clock.jd),
      moonFlybyDays: flight.moonFlybyDays(clock.jd),
      slowTo: milestoneSlow(list, clock.jd),
    }),
    endJd: () => Math.min(jdFromDate(new Date()), flight.endJd),
  });
  const hold = createCameraHold({ clock, controller });
  const swing = createCameraSwing({ camera, controller, id });

  const inOrbit = (jd) => jd > flight.arrivalJd - 1;

  async function load() {
    const [data, model] = await Promise.all([fetchJson(mission.dataUrl), loadSpacecraftModel(mission.modelUrl)]);
    flight = mission.create(data);
    cruiseEnd = flight.arrivalJd - 30;
    craft = addCraft({ scene, world, labels }, {
      id, name, color, model, magnify: mission.magnify, flight, untilJd: flight.endJd,
      shows: (jd) => jd < cruiseEnd || (jd >= pathFrom && jd <= pathTo),
      carried: mission.loopsFollowPlanet ? { body: planet, weight: (jd) => smoothstep(cruiseEnd, flight.arrivalJd - 1, jd) } : null,
    });
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see backdropDir) behind it if given. The
   * clock waits for the camera to arrive. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    autoPace.start();
    hold.hold();
    swing.reset();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(id, backdrop ? { dir: backdropDir(clock.jd, backdrop, flight.positionKm) } : {});
  }

  /** Scene-frame direction of travel. */
  const aheadDir = () => travelDir((jd) => flight.displayKm(jd, world.t), clock.jd);

  const stopBody = () => mission.nextStop(flight.events, clock.jd)?.body ?? planet;

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', a body (the planet, 'earth'), or 'next' (ahead, turned just
   * enough to keep the next stop in the picture).
   */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    const target = kind === 'next' ? stopBody() : kind;
    facedTarget = target;
    const toTarget = () => unit(sub(world.positionKm(target), world.positionKm(id)));
    if (kind === 'next') return () => lookKeepingInView(aheadDir(), toTarget(), camera);
    return toTarget;
  }

  function setFacing(kind) {
    facing = kind;
    controller.setLook(lookDirFor(kind));
  }

  return {
    id,
    name,
    hotkey: mission.hotkey,
    color,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: id,

    async start() {
      if (!flight) await load();
      list = mission.milestones(flight, jdFromDate(new Date()));
      setCraftVisible(craft.view, craft.path.line, true);
      facing = planet;
      jumpTo(flight.launchJd, mission.backdrop.launch);
    },

    stop() {
      setCraftVisible(craft.view, craft.path.line, false);
      hold.release();
      if (controller.focusId === id) controller.focus(planet);
    },

    update({ jd }) {
      const { view, path } = craft;
      hold.update();
      autoPace.update(jd);

      // The dish faces Earth, or the sunshade the Sun.
      view.pointAt(toFaced.subVectors(world.views.get(mission.faces ?? 'earth').group.position, view.group.position));
      // In orbit, following from outside, the camera turns with the spacecraft
      // as it swings round the planet, so the planet stays where it is in the picture.
      planetDir.copy(world.views.get(planet).group.position).sub(view.group.position).normalize();
      swing.update(planetDir, inOrbit(jd));
      // Riding on board, the model would only be in the way.
      view.mesh.visible = !cameraAboard(view, camera, controller);
      if (mission.lost) {
        const gone = jd > flight.endJd; // burned up or crashed: no label, and no model
        view.hidden = gone;
        if (gone) view.mesh.visible = false;
      }
      mission.eachFrame?.(view, flight, jd);
      if (controller.firstPerson && facing === 'next' && stopBody() !== facedTarget) setFacing('next');

      [pathFrom, pathTo] = orbitPathWindow(flight.passes, jd, cruiseEnd, flight.endJd);
      path.draw(jd, world.t, controller.originKm, world.positionKm(id));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, autoPace.on, inOrbit(clock.jd)].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const controls = [viewControl(controller, id, () => lookDirFor(facing))];
      if (controller.firstPerson) controls.push(facingControl(facings, facing, setFacing));
      controls.push(autoPace.control());
      return {
        name,
        type: mission.type,
        color,
        facts: [...mission.facts, ['Drawn', `${mission.magnify.toLocaleString('en-US')}× real size`]],
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, mission.backdrop[m.id])),
        description: current ? current.text : mission.waiting,
      };
    },

    liveRows() {
      const { truePos } = craft;
      const jd = Math.min(clock.jd, flight.endJd);
      const dEarth = len(sub(truePos, world.trueHeliocentricKm('earth')));
      const rows = [['Mission time', clock.jd >= flight.launchJd ? formatElapsed(jd - flight.launchJd) : 'Not yet launched']];
      if (inOrbit(jd)) {
        const dPlanet = len(sub(truePos, world.trueHeliocentricKm(planet)));
        rows.push(dPlanet < 3 * planetRadiusKm
          ? [`Above ${planetName}'s ${mission.ground ?? 'clouds'}`, formatKm(mission.aboveKm(flight, jd, dPlanet))]
          : [`From ${planetName}`, formatKm(dPlanet)]);
        rows.push(['Speed', `${flight.orbit.speedKmS(jd).toFixed(1)} km/s`]);
        rows.push([`Orbits of ${planetName}`, formatThousands(flight.orbits(jd))]);
        rows.push(...(mission.orbitRows?.(flight, jd) ?? []));
        for (const [moon, nearKm] of Object.entries(mission.nearMoonKm)) {
          const d = len(sub(truePos, world.trueHeliocentricKm(moon)));
          if (d < nearKm) rows.push([`From ${BODY_BY_ID[moon].name}`, formatKm(d)]);
        }
      } else {
        const dSun = len(truePos);
        rows.push(['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`]);
        rows.push(['Speed', `${flight.speedKmS(jd).toFixed(1)} km/s`]);
      }
      rows.push(['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`]);
      rows.push(['Signal takes', formatLightTime(dEarth)]);
      const next = mission.nextStop(flight.events, jd);
      if (next && mission.passesAreStops && next.body === planet && inOrbit(jd)) rows.push(['Next close pass', formatCountdown(next.jd - jd)]);
      else if (next) rows.push(['Next stop', `${BODY_BY_ID[next.body].name} · ${formatCountdown(next.jd - jd)}`]);
      if (jd > flight.events.flownUntil) rows.push(['Path', 'JPL\'s plan, not yet flown']);
      return rows;
    },
  };
}
