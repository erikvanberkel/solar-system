import * as THREE from 'three';
import { createArtemis, milestones, paceSpeed, LAUNCH_JD } from '../astro/artemis.js';
import { milestoneSlow, currentMilestone } from '../astro/flight.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { dateFromJd } from '../astro/time.js';
import { mapHeliocentric, moonOffsetFactor } from '../scale.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { formatKm, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';

const ID = 'artemis1';
const NAME = 'Artemis I';
const COLOR = '#ff7b72';
const MAGNIFY = 1000; // 19 m across its solar wings; drawn 19 km across so it can be seen at all
const MOON_RADIUS_KM = 1737.4;
const NEAR_MOON_KM = 1e4; // show the height above the Moon within this range
// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.05, turn: -0.3 },
  flyby: { body: 'moon', leadDays: 0, turn: -0.3 },
  dro: { body: 'moon', leadDays: 0, turn: -0.3 },
  farthest: { body: 'earth', leadDays: 0, turn: -0.12 },
  leaveDro: { body: 'moon', leadDays: 0, turn: -0.3 },
  returnFlyby: { body: 'moon', leadDays: 0, turn: -0.3 },
  splashdown: { body: 'earth', leadDays: 0, turn: -0.3 },
};
const FACING = { moon: 'Moon', earth: 'Earth', ahead: 'Ahead' };

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Earth or the Moon as shown at scale t, heliocentric ecliptic km (as the world places them). */
function shownBodyKm(body, t, planets) {
  const earth = mapHeliocentric(planets.earth, t);
  if (body === 'earth') return earth;
  const f = moonOffsetFactor(t);
  return [0, 1, 2].map((k) => earth[k] + (planets.moon[k] - planets.earth[k]) * f);
}

/**
 * Scenario: Orion's flight on Artemis I, the first flight of NASA's Moon
 * rocket, along the as-flown trajectory JPL publishes (a bundled copy;
 * refresh it with scripts/fetch-artemis.mjs): out past the Moon, half a lap
 * of a distant orbit round it, and home. It can be followed from outside or
 * ridden in first person.
 */
export function createArtemisScenario({ scene, camera, world, clock, controller, labels, dataUrl = 'data/artemis1.json', modelUrl = 'models/orion' }) {
  let orion = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let auto = false;
  let autoSpeed = 0;
  let facing = 'moon';
  let waitingForCamera = false;
  let swingBody = null; // the body the following camera turns with
  const bodyDir = new THREE.Vector3(); // from the spacecraft, scene frame
  const lastBodyDir = new THREE.Vector3();
  const swing = new THREE.Quaternion();
  const ahead = new THREE.Vector3();

  async function load() {
    const [data, model] = await Promise.all([
      fetch(dataUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${dataUrl}: HTTP ${r.status}`)))),
      loadSpacecraftModel(modelUrl),
    ]);
    orion = createArtemis(data);
    list = milestones(orion.events);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    path = createFlightPath({ flight: orion, color: COLOR });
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

  function setVisible(on) {
    view.hidden = !on;
    view.group.visible = on;
    path.line.visible = on;
  }

  function pace() {
    autoSpeed = paceSpeed({
      fromEarthKm: orion.fromEarthKm(clock.jd, planetsNow),
      fromMoonKm: orion.fromMoonKm(clock.jd, planetsNow),
      slowTo: milestoneSlow(list, clock.jd),
    });
    clock.speed = autoSpeed;
  }

  /** Camera direction (from the spacecraft) that puts a body behind it, turned off to the left. */
  function backdropDir({ body, leadDays, turn }) {
    const jd = clock.jd + leadDays;
    const planets = heliocentricPositions(jd);
    const v = unit(eclToScene(sub(orion.displayKm(jd, world.t, planets), shownBodyKm(body, world.t, planets))));
    const c = Math.cos(turn), s = Math.sin(turn);
    return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. The clock
   * waits for the camera to arrive. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    world.compute(clock.jd, world.t);
    auto = true;
    pace();
    clock.paused = true;
    waitingForCamera = true;
    swingBody = null;
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(ID, backdrop ? { dir: backdropDir(backdrop) } : {});
  }

  /** Scene-frame direction of travel, as drawn. */
  function aheadDir() {
    const step = 30 / 86400;
    const at = (jd) => eclToScene(orion.displayKm(jd, world.t));
    return unit(sub(at(clock.jd + step), at(clock.jd - step)));
  }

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
      setVisible(true);
      facing = 'moon';
      jumpTo(orion.startJd, BACKDROP.launch);
    },

    stop() {
      setVisible(false);
      if (waitingForCamera) {
        waitingForCamera = false;
        clock.paused = false;
      }
      if (controller.focusId === ID) controller.focus('earth');
    },

    update({ jd }) {
      if (waitingForCamera && !controller.isFlying()) {
        waitingForCamera = false;
        clock.paused = false;
      }
      // The clock paces itself until the user picks a speed; it stops where the path ends.
      if (auto && !clock.paused) {
        if (clock.speed !== autoSpeed) {
          auto = false;
        } else if (jd >= orion.endJd) {
          clock.jd = orion.endJd;
          clock.paused = true;
          auto = false;
        } else {
          pace();
        }
      }

      // Nose along the path.
      const dir = aheadDir();
      view.pointAt(ahead.set(dir[0], dir[1], dir[2]));
      // Following from outside, the camera turns with the spacecraft round
      // whichever of Earth and the Moon is nearer, so that body stays where it
      // is in the picture as Orion swings past it.
      const near = orion.fromMoonKm(jd, planetsNow) < orion.fromEarthKm(jd, planetsNow) ? 'moon' : 'earth';
      bodyDir.copy(world.views.get(near).group.position).sub(view.group.position).normalize();
      if (near === swingBody && controller.focusId === ID && !controller.firstPerson && !controller.isFlying()) {
        camera.position.applyQuaternion(swing.setFromUnitVectors(lastBodyDir, bodyDir));
        camera.lookAt(0, 0, 0);
      }
      swingBody = near;
      lastBodyDir.copy(bodyDir);
      // Riding on board, the model would only be in the way.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = !(controller.firstPerson && cameraKm < 2 * view.radiusKm);

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, auto].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const onBoard = controller.firstPerson;
      const controls = [
        {
          label: 'View',
          options: [
            { label: 'Follow', active: !onBoard, select: () => controller.setFirstPerson(false) },
            {
              label: 'On board',
              active: onBoard,
              select: () => {
                if (controller.focusId !== ID) controller.focus(ID, { instant: true });
                controller.setFirstPerson(true, { lookDir: lookDirFor(facing) });
              },
            },
          ],
        },
      ];
      if (onBoard) {
        controls.push({
          label: 'Facing',
          options: Object.entries(FACING).map(([kind, label]) => ({ label, active: facing === kind, select: () => setFacing(kind) })),
        });
      }
      controls.push({
        label: 'Clock',
        options: [
          {
            label: 'Auto pace',
            active: auto,
            select: () => {
              auto = !auto;
              if (auto) {
                clock.paused = false;
                pace();
              }
            },
          },
        ],
      });
      return {
        name: NAME,
        type: 'Uncrewed test flight · NASA, with ESA',
        color: COLOR,
        facts: [
          ['Launched', '16 Nov 2022 · SLS'],
          ['Crew', 'None · three mannequins'],
          ['Orion', '5 m across · 19 m with its wings'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: list.map((m) => ({
          id: m.id,
          label: m.label,
          note: formatDateUTC(dateFromJd(m.jd)),
          current: m === current,
          done: current !== null && m.jd < current.jd,
          go: () => jumpTo(m.jumpJd, BACKDROP[m.id]),
        })),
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
