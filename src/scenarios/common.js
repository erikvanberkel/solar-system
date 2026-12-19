// What the spacecraft scenarios share: the clock pacing itself to the story,
// the camera following a craft, and the card's usual controls and steps.
import * as THREE from 'three';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { dateFromJd } from '../astro/time.js';
import { sub, unit } from '../astro/vec3.js';
import { createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { formatDateUTC } from '../ui/format.js';
import { lookKeepingInView } from '../camera/framing.js';

/**
 * The clock pacing itself: `speed()` gives the speed for the clock's time.
 * It lets go once the user picks a speed of their own, and stops the clock on
 * reaching `endJd()`.
 */
export function createAutoPace({ clock, speed, endJd }) {
  let on = false;
  let set = 0; // the speed it last gave the clock
  const pace = () => {
    set = speed();
    clock.speed = set;
  };
  const toggle = () => {
    on = !on;
    if (on) {
      clock.paused = false;
      pace();
    }
  };
  return {
    get on() {
      return on;
    },
    /** Takes the clock, as a jump to a step does. */
    start() {
      on = true;
      pace();
    },
    update(jd) {
      if (!on || clock.paused) return;
      if (clock.speed !== set) {
        on = false;
        return;
      }
      const end = endJd();
      if (jd >= end) {
        clock.jd = end;
        clock.paused = true;
        on = false;
      } else {
        pace();
      }
    },
    /** The card's Clock control. */
    control: () => ({ label: 'Clock', options: [{ label: 'Auto pace', active: on, select: toggle }] }),
  };
}

/**
 * Holds the clock while the camera flies to a new view, where the story would
 * otherwise run on without it (a probe swinging round the Sun, a flyby's
 * minutes); it lets go once the camera has arrived, or the scenario stops.
 */
export function createCameraHold({ clock, controller }) {
  let holding = false;
  const release = () => {
    if (!holding) return;
    holding = false;
    clock.paused = false;
  };
  return {
    hold() {
      clock.paused = true;
      holding = true;
    },
    release,
    update() {
      if (!controller.isFlying()) release();
    },
  };
}

/**
 * Following craft `id` from outside, turns the camera with it round a body, so
 * the body stays where it is in the picture. `update` takes the direction from
 * the craft to the body each frame (scene frame, unit length).
 */
export function createCameraSwing({ camera, controller, id }) {
  const last = new THREE.Vector3();
  const swing = new THREE.Quaternion();
  return {
    /** Forgets the last direction, so the next frame does not turn (after a jump, or on changing body). */
    reset() {
      last.set(0, 0, 0);
    },
    update(dir, enabled = true) {
      if (enabled && last.lengthSq() > 0 && controller.focusId === id && !controller.firstPerson && !controller.isFlying()) {
        camera.position.applyQuaternion(swing.setFromUnitVectors(last, dir));
        camera.lookAt(0, 0, 0);
      }
      last.copy(dir);
    },
  };
}

/**
 * Puts a craft flying `flight` (see createFlight) in the world, so that it
 * can be focused, flown to and labelled like a body, with the line along its
 * path (`shows` and `carried` as for createFlightPath). `model` and `magnify`
 * are as for createSpacecraftView; the camera frames it from `frameRadii`
 * times its drawn size away. After `untilJd` it stays where it was then. Gives its `view` and
 * `path`, and where it (`truePos`, true heliocentric km) and the planets
 * (`planets`) were when the world was last worked out.
 */
export function addCraft({ scene, world, labels }, { id, name, color, model, magnify, flight, frameRadii = 4, untilJd = Infinity, shows, carried }) {
  const view = createSpacecraftView({ id, name, color, model, magnify });
  const path = createFlightPath({ flight, color, shows, carried });
  const craft = { view, path, truePos: [0, 0, 0], planets: null };
  scene.add(path.line);
  world.addObject({
    id,
    view,
    radiusKm: 1.1 * view.radiusKm,
    frameDistanceKm: frameRadii * view.radiusKm,
    compute(jd, t, planets) {
      craft.planets = planets;
      craft.truePos = flight.positionKm(Math.min(jd, untilJd), planets);
      return eclToScene(flight.display(craft.truePos, t, planets));
    },
    trueHeliocentricKm: () => craft.truePos,
  });
  labels.add(id, view);
  return craft;
}

/** Whether the camera rides on board the craft, where its model would only be in the way. */
export function cameraAboard(view, camera, controller) {
  return controller.firstPerson && camera.position.distanceTo(view.group.position) * KM_PER_UNIT < 2 * view.radiusKm;
}

/** Shows or hides a craft: its model, its label and the line drawn along its path. */
export function setCraftVisible(view, line, on) {
  view.hidden = !on;
  view.group.visible = on;
  line.visible = on;
}

/** The card's View control: following craft `id` from outside, or riding on board facing `lookDir()`. */
export function viewControl(controller, id, lookDir) {
  const onBoard = controller.firstPerson;
  return {
    label: 'View',
    options: [
      { label: 'Follow', active: !onBoard, select: () => controller.setFirstPerson(false) },
      {
        label: 'On board',
        active: onBoard,
        select: () => {
          if (controller.focusId !== id) controller.focus(id, { instant: true });
          controller.setFirstPerson(true, { lookDir: lookDir() });
        },
      },
    ],
  };
}

/** The card's Facing control on board: `options` are [kind, label] pairs. */
export function facingControl(options, facing, setFacing) {
  return {
    label: 'Facing',
    options: options.map(([kind, label]) => ({ label, active: facing === kind, select: () => setFacing(kind) })),
  };
}

/** The card's steps for a list of milestones, each going where `go(milestone)` takes it. */
export function milestoneSteps(list, current, go) {
  return list.map((m) => ({
    id: m.id,
    label: m.label,
    note: formatDateUTC(dateFromJd(m.jd)),
    current: m === current,
    done: current !== null && m.jd < current.jd,
    go: () => go(m),
  }));
}

/**
 * Camera direction (from a craft) that puts `body` behind it as things stand
 * `leadDays` after jd (at jd unless given), turned `turn` radians round the
 * vertical (negative: to the left, clear of the info card) and lifted a little. `craftKm(jd, planets)`
 * and `bodyKm(body, planets)` place the two (heliocentric ecliptic km).
 */
export function backdropDir(jd, { body, leadDays = 0, turn = -0.2 }, craftKm, bodyKm = (id, planets) => planets[id]) {
  const at = jd + leadDays;
  const planets = heliocentricPositions(at);
  const v = unit(eclToScene(sub(craftKm(at, planets), bodyKm(body, planets))));
  const c = Math.cos(turn), s = Math.sin(turn);
  return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
}

/**
 * The stretch of an orbiter's path to draw at jd, as [from, to]: from the
 * pass closest to the planet before last to the pass after next (`passes`,
 * each { jd }), so that years of loops do not pile up. During the first loops
 * it runs on from the end of the way out (`cruiseEnd`); past the last pass, to
 * the end of the flight (`endJd`).
 */
export function orbitPathWindow(passes, jd, cruiseEnd, endJd) {
  const i = passes.findIndex((p) => p.jd > jd); // the next pass, or -1 past the last
  const from = i >= 0 && i < 2 ? cruiseEnd : passes[(i < 0 ? passes.length : i) - 2].jd;
  const to = i < 0 ? endJd : passes[Math.min(i + 1, passes.length - 1)].jd;
  return [from, to];
}

/** Scene-frame direction of travel at jd, from where the craft is shown a minute apart (`shownKm(jd)`, ecliptic km). */
export function travelDir(shownKm, jd) {
  const step = 30 / 86400;
  return unit(sub(eclToScene(shownKm(jd + step)), eclToScene(shownKm(jd - step))));
}

/**
 * For a craft's first-person view: a function giving the scene-frame direction
 * from the craft `id` to the body `target`. Given `aheadDir` (the way the craft
 * is flying), it turns toward the body only as far as keeps that way in view.
 */
export function lookToward({ world, camera }, id, target, aheadDir = null) {
  const toTarget = () => unit(sub(world.positionKm(target), world.positionKm(id)));
  return aheadDir ? () => lookKeepingInView(aheadDir(), toTarget(), camera) : toTarget;
}

/** The card's fact saying how much larger than life a craft is drawn. */
export const drawnFact = (magnify) => ['Drawn', `${magnify.toLocaleString('en-US')}× real size`];
