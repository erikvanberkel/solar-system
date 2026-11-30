import * as THREE from 'three';
import { createParker, paceSpeed, milestones, currentMilestone, sunlightFactor, nextStop } from '../astro/parker.js';
import { lookKeepingInView } from '../camera/framing.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { mapNearPlanets } from '../scale.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { formatKm, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';

const ID = 'parker';
const NAME = 'Parker Solar Probe';
const COLOR = '#ff9a5c';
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
const FACING = { sun: 'Sun', earth: 'Earth', ahead: 'Ahead', next: 'Next stop' };
const STOP_NAMES = { venus: 'Venus', sun: 'Sun' };

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Scenario: Parker Solar Probe's flight from launch to today, along the
 * trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-parker.mjs): seven Venus flybys that pull its orbit ever
 * closer to the Sun, and the loops past the Sun they lead to. Its heat shield
 * always faces the Sun. It can be followed from outside or ridden in first person.
 */
export function createParkerScenario({ scene, camera, world, clock, controller, labels, dataUrl = 'data/parker.json', modelUrl = 'models/parker' }) {
  let parker = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let auto = false;
  let autoSpeed = 0;
  let facing = 'sun';
  let facedTarget = null;
  let waitingForCamera = false;
  const sunDir = new THREE.Vector3(); // from the probe, scene frame
  const lastSunDir = new THREE.Vector3();
  const swing = new THREE.Quaternion();

  async function load() {
    const [data, model] = await Promise.all([
      fetch(dataUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${dataUrl}: HTTP ${r.status}`)))),
      loadSpacecraftModel(modelUrl),
    ]);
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

  function setVisible(on) {
    view.hidden = !on;
    view.group.visible = on;
    path.line.visible = on;
  }

  function pace() {
    autoSpeed = paceSpeed({ angularRate: parker.angularRate(clock.jd), nearestKm: parker.nearest(clock.jd, planetsNow).distanceKm });
    clock.speed = autoSpeed;
  }

  /** Camera direction (from the spacecraft) that puts a body behind it, turned off to the left. */
  function backdropDir({ body, leadDays, turn }) {
    const jd = clock.jd + leadDays;
    const planets = heliocentricPositions(jd);
    const v = unit(eclToScene(sub(parker.positionKm(jd, planets), planets[body])));
    const c = Math.cos(turn), s = Math.sin(turn);
    return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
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
    auto = true;
    pace();
    clock.paused = true;
    waitingForCamera = true;
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(ID, backdrop ? { dir: backdropDir(backdrop) } : {});
  }

  /** Scene-frame direction of travel. */
  function aheadDir() {
    const step = 30 / 86400;
    const at = (jd) => eclToScene(parker.displayKm(jd, world.t));
    return unit(sub(at(clock.jd + step), at(clock.jd - step)));
  }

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
      setVisible(true);
      facing = 'sun';
      jumpTo(parker.launchJd, BACKDROP.launch);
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
      // The clock paces itself until the user picks a speed; it stops on reaching today.
      if (auto && !clock.paused) {
        const now = jdFromDate(new Date());
        if (clock.speed !== autoSpeed) {
          auto = false;
        } else if (jd >= now) {
          clock.jd = now;
          clock.paused = true;
          auto = false;
        } else {
          pace();
        }
      }

      // The heat shield faces the Sun. Following from outside, the camera turns
      // with the probe as it swings round the Sun (half a turn in a few days
      // near its closest), so the Sun stays where it is in the picture.
      sunDir.copy(world.views.get('sun').group.position).sub(view.group.position).normalize();
      view.pointAt(sunDir);
      if (controller.focusId === ID && !controller.firstPerson && !controller.isFlying() && lastSunDir.lengthSq() > 0) {
        camera.position.applyQuaternion(swing.setFromUnitVectors(lastSunDir, sunDir));
        camera.lookAt(0, 0, 0);
      }
      lastSunDir.copy(sunDir);
      // Riding on board, the model would only be in the way.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = !(controller.firstPerson && cameraKm < 2 * view.radiusKm);
      // On to the next stop: turn to it smoothly rather than jump.
      if (controller.firstPerson && facing === 'next' && nextStop(parker.events, jd).body !== facedTarget) setFacing('next');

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
        type: 'Solar probe · NASA / Johns Hopkins APL',
        color: COLOR,
        facts: [
          ['Launched', '12 Aug 2018 · Delta IV Heavy'],
          ['Mass', '685 kg'],
          ['Heat shield', '2.3 m · 11.4 cm thick'],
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
