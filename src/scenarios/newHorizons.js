import { createNewHorizons, paceSpeed, milestones, currentMilestone, nextStop } from '../astro/newHorizons.js';
import { lookKeepingInView } from '../camera/framing.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { PLUTO_RADIUS_KM } from '../scale.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';

const ID = 'newhorizons';
const NAME = 'New Horizons';
const COLOR = '#f2a0c8';
const MAGNIFY = 1000; // the 2.1 m dish is drawn 2.1 km across, or it could not be seen or rendered
const NEAR_KM = 5e7; // show the distance to Jupiter or Pluto within this range
const NEAR_CHARON_KM = 1e6;
const ABOVE_KM = 1e5; // show the height above Pluto within this range
const LIFTOFF_JD = jdFromDate(new Date(Date.UTC(2006, 0, 19, 19, 0))); // JPL's track starts 51 minutes later
// What to frame behind the spacecraft at a milestone. Leaving Earth, its direction swings
// round fast for the first hours, so the camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  jupiter: { body: 'jupiter', leadDays: 0 },
  heart: { body: 'pluto', leadDays: 0 },
  pluto: { body: 'pluto', leadDays: 0 },
  charon: { body: 'charon', leadDays: 0 },
  behind: { body: 'pluto', leadDays: 0 },
};

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Scenario: New Horizons' flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-new-horizons.mjs):
 * past Jupiter, through the Pluto system in July 2015, on past Arrokoth and
 * out through the Kuiper Belt. It can be followed from outside or ridden in
 * first person.
 */
export function createNewHorizonsScenario({ scene, camera, world, clock, controller, labels, dataUrl = 'data/new-horizons.json', modelUrl = 'models/new-horizons' }) {
  let nh = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let auto = false;
  let autoSpeed = 0;
  let facing = 'stop';
  let facedTarget = null;
  let waitingForCamera = false;

  async function load() {
    const [data, model] = await Promise.all([
      fetch(dataUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${dataUrl}: HTTP ${r.status}`)))),
      loadSpacecraftModel(modelUrl),
    ]);
    nh = createNewHorizons(data);
    view = createSpacecraftView({ id: ID, name: NAME, color: COLOR, model, magnify: MAGNIFY });
    path = createFlightPath({ flight: nh, color: COLOR });
    scene.add(path.line);
    world.addObject({
      id: ID,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 4 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = nh.positionKm(jd, planets);
        return eclToScene(nh.display(truePos, t, planets));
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
    autoSpeed = paceSpeed({ nearestKm: nh.nearest(clock.jd, planetsNow).distanceKm, sunDistanceKm: len(truePos) });
    clock.speed = autoSpeed;
  }

  /** Camera direction (from the spacecraft) that puts a body behind it, a little off-centre. */
  function backdropDir({ body, leadDays }) {
    const jd = clock.jd + leadDays;
    const planets = heliocentricPositions(jd);
    const v = unit(eclToScene(sub(nh.positionKm(jd, planets), planets[body])));
    const a = -0.2, c = Math.cos(a), s = Math.sin(a); // to the left, clear of the info card
    return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
  }

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * spacecraft, with a `backdrop` (see BACKDROP) behind it if given. The clock
   * waits for the camera to arrive: the flyby's moments are minutes apart. On
   * board, the view stays on board.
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
    const at = (jd) => eclToScene(nh.displayKm(jd, world.t));
    return unit(sub(at(clock.jd + step), at(clock.jd - step)));
  }

  /**
   * A function giving the scene-frame direction the first-person view should
   * face: 'ahead', a body ('charon', 'earth'), 'stop' (the next stop: Jupiter,
   * then Pluto, which stays it to look back on) or 'next' (ahead, turned just
   * enough to keep the next stop in the picture).
   */
  function lookDirFor(kind) {
    if (kind === 'ahead') return aheadDir;
    const target = kind === 'stop' || kind === 'next' ? nextStop(nh.events, clock.jd).body : kind;
    facedTarget = target;
    const toTarget = () => unit(sub(world.positionKm(target), world.positionKm(ID)));
    if (kind === 'next') return () => lookKeepingInView(aheadDir(), toTarget(), camera);
    return toTarget;
  }

  /** Pluto is the last stop: past it, it stays there to look back on, but there is nothing left to keep in view ahead. */
  const pastLastStop = (jd) => jd > nh.events.pluto.jd;

  /** Turns the first-person view; past the last stop, the next-stop view looks ahead. */
  function setFacing(kind) {
    facing = kind === 'next' && pastLastStop(clock.jd) ? 'ahead' : kind;
    controller.setLook(lookDirFor(facing));
  }

  /** The next milestone after jd (today excluded), or null. */
  const nextMilestone = (jd) => list.find((m) => m.jd > jd && m.id !== 'today') ?? null;

  return {
    id: ID,
    name: NAME,
    hotkey: 'z',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!nh) await load();
      list = milestones(nh.events, jdFromDate(new Date()));
      setVisible(true);
      facing = 'stop';
      jumpTo(nh.launchJd, BACKDROP.launch);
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

      // The dish faces Earth.
      view.pointAt(world.views.get('earth').group.position.clone().sub(view.group.position));
      // Riding on board, the model would only be in the way.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = !(controller.firstPerson && cameraKm < 2 * view.radiusKm);
      // Past Jupiter, the next stop turns to Pluto: turn to it smoothly rather than jump. Past Pluto, Next stop looks ahead.
      const stopChanged = (facing === 'stop' || facing === 'next') && nextStop(nh.events, jd).body !== facedTarget;
      if (controller.firstPerson && (stopChanged || (facing === 'next' && pastLastStop(jd)))) setFacing(facing);

      path.draw(jd, world.t, controller.originKm, world.positionKm(ID));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, nextStop(nh.events, clock.jd).body, pastLastStop(clock.jd), auto].join('|');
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
                if (facing === 'next' && pastLastStop(clock.jd)) facing = 'ahead';
                controller.setFirstPerson(true, { lookDir: lookDirFor(facing) });
              },
            },
          ],
        },
      ];
      if (onBoard) {
        const stop = BODY_BY_ID[nextStop(nh.events, clock.jd).body].name;
        const options = [['stop', stop], ['charon', 'Charon'], ['earth', 'Earth'], ['ahead', 'Ahead']];
        if (!pastLastStop(clock.jd)) options.push(['next', 'Next stop']);
        controls.push({
          label: 'Facing',
          options: options.map(([kind, label]) => ({ label, active: facing === kind, select: () => setFacing(kind) })),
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
        type: 'Interplanetary probe · NASA / Johns Hopkins APL',
        color: COLOR,
        facts: [
          ['Launched', '19 Jan 2006 · Atlas V'],
          ['Mass', '478 kg'],
          ['Dish', '2.1 m across'],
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
        description: current ? current.text : 'On the launch pad at Cape Canaveral, waiting for 19 January 2006.',
      };
    },

    liveRows() {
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
      const nearest = nh.nearest(jd, planetsNow);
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
