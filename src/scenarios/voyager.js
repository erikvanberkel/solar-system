import { createVoyager, paceSpeed, milestones, currentMilestone, nextStop } from '../astro/voyager.js';
import { lookKeepingInView } from '../camera/framing.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { mapNearPlanets } from '../scale.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createFlightPath } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatDateUTC, formatCountdown } from '../ui/format.js';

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
const MAGNIFY = 1000; // the 3.7 m dish is drawn 3.7 km across, or it could not be seen or rendered
const NEAR_PLANET_KM = 5e7; // show the distance to a planet within this range
// What to frame behind the spacecraft at a milestone. Leaving Earth, its direction swings
// round fast for the first hours, so the camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  jupiter: { body: 'jupiter', leadDays: 0 },
  saturn: { body: 'saturn', leadDays: 0 },
  uranus: { body: 'uranus', leadDays: 0 },
  neptune: { body: 'neptune', leadDays: 0 },
};

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Scenario: a Voyager's flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-voyager.mjs).
 * The spacecraft can be followed from outside or ridden in first person.
 * `mission` picks the spacecraft: Voyager 1 unless given (the two were built alike, so they share a model).
 */
export function createVoyagerScenario({ scene, camera, world, clock, controller, labels, mission = VOYAGER_1, modelUrl = 'models/voyager1' }) {
  const { id, name, color, dataUrl } = mission;
  let voyager = null;
  let view = null;
  let path = null;
  let list = [];
  let truePos = [0, 0, 0];
  let planetsNow = null;
  let auto = false;
  let autoSpeed = 0;
  let facing = 'planet';
  let facedTarget = null;

  const display = (jd, t, planets) => eclToScene(voyager.displayKm(jd, t, planets));

  async function load() {
    const [data, model] = await Promise.all([
      fetch(dataUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${dataUrl}: HTTP ${r.status}`)))),
      loadSpacecraftModel(modelUrl),
    ]);
    voyager = createVoyager(data);
    view = createSpacecraftView({ id, name, color, model, magnify: MAGNIFY });
    path = createFlightPath({ flight: voyager, color });
    scene.add(path.line);
    world.addObject({
      id,
      view,
      radiusKm: 1.1 * view.radiusKm,
      frameDistanceKm: 4 * view.radiusKm,
      compute(jd, t, planets) {
        planetsNow = planets;
        truePos = voyager.positionKm(jd, planets);
        return eclToScene(mapNearPlanets(truePos, t, voyager.anchors(planets)));
      },
      trueHeliocentricKm: () => truePos,
    });
    labels.add(id, view);
  }

  function setVisible(on) {
    view.hidden = !on;
    view.group.visible = on;
    path.line.visible = on;
  }

  function pace() {
    autoSpeed = paceSpeed({
      nearestKm: voyager.nearest(clock.jd, planetsNow).distanceKm,
      sunDistanceKm: len(truePos),
      flybyAhead: nextStop(voyager.events, clock.jd) !== null,
    });
    clock.speed = autoSpeed;
  }

  /** Camera direction (from the spacecraft) that puts a body behind it, a little off-centre. */
  function backdropDir({ body, leadDays }) {
    const jd = clock.jd + leadDays;
    const planets = heliocentricPositions(jd);
    const v = unit(eclToScene(sub(voyager.positionKm(jd, planets), planets[body])));
    const a = -0.2, c = Math.cos(a), s = Math.sin(a); // to the left, clear of the info card
    return unit([v[0] * c + v[2] * s, v[1] + 0.18, -v[0] * s + v[2] * c]);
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
    auto = true;
    pace();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(id, backdrop ? { dir: backdropDir(backdrop) } : {});
  }

  /** What "the next planet" is right now: the one ahead, or the Sun once the last is behind. */
  function planetAhead() {
    return nextStop(voyager.events, clock.jd)?.body ?? 'sun';
  }

  /** Scene-frame direction of travel. */
  function aheadDir() {
    const step = 30 / 86400;
    return unit(sub(display(clock.jd + step, world.t), display(clock.jd - step, world.t)));
  }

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
      setVisible(true);
      facing = 'planet';
      jumpTo(voyager.launchJd, BACKDROP.launch);
    },

    stop() {
      setVisible(false);
      if (controller.focusId === id) controller.focus('earth');
    },

    update({ jd }) {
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

      view.pointAt(world.views.get('earth').group.position.clone().sub(view.group.position));
      // Riding on board, the model would only be in the way.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = !(controller.firstPerson && cameraKm < 2 * view.radiusKm);
      if (controller.firstPerson && (facing === 'planet' || facing === 'next') && planetAhead() !== facedTarget) setFacing(facing);

      path.draw(jd, world.t, controller.originKm, world.positionKm(id));
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, clock.jd)?.id, controller.firstPerson, facing, planetAhead(), auto].join('|');
    },

    card() {
      const current = currentMilestone(list, clock.jd);
      const onBoard = controller.firstPerson;
      const ahead = planetAhead();
      const controls = [
        {
          label: 'View',
          options: [
            { label: 'Follow', active: !onBoard, select: () => controller.setFirstPerson(false) },
            {
              label: 'On board',
              active: onBoard,
              select: () => {
                if (controller.focusId !== id) controller.focus(id, { instant: true });
                if (facing === 'next' && !nextStop(voyager.events, clock.jd)) facing = 'ahead';
                controller.setFirstPerson(true, { lookDir: lookDirFor(facing) });
              },
            },
          ],
        },
      ];
      if (onBoard) {
        const options = [
          { label: ahead === 'sun' ? 'Sun' : BODY_BY_ID[ahead].name, active: facing === 'planet', select: () => setFacing('planet') },
          { label: 'Earth', active: facing === 'earth', select: () => setFacing('earth') },
          { label: 'Ahead', active: facing === 'ahead', select: () => setFacing('ahead') },
        ];
        if (ahead !== 'sun') options.push({ label: 'Next stop', active: facing === 'next', select: () => setFacing('next') });
        controls.push({ label: 'Facing', options });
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
      const nearest = voyager.nearest(jd, planetsNow);
      if (nearest.id !== 'earth' && nearest.distanceKm < NEAR_PLANET_KM) {
        rows.push([`From ${BODY_BY_ID[nearest.id].name}`, formatKm(nearest.distanceKm)]);
      }
      const next = nextStop(voyager.events, jd);
      if (next) rows.push(['Next stop', `${BODY_BY_ID[next.body].name} · ${formatCountdown(next.jd - jd)}`]);
      return rows;
    },
  };
}
