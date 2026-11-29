import { createVoyager, paceSpeed, milestones, currentMilestone } from '../astro/voyager.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { mapNearPlanets } from '../scale.js';
import { loadSpacecraftModel, createSpacecraftView } from '../scene/spacecraft.js';
import { createPathLine } from '../scene/pathLine.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatDateUTC } from '../ui/format.js';

const ID = 'voyager1';
const COLOR = '#ffd27d';
const MAGNIFY = 1000; // the 3.7 m dish is drawn 3.7 km across, or it could not be seen or rendered
const TARGET_LINGER_DAYS = 5; // keep facing a planet this long after passing it
const NEAR_PLANET_KM = 5e7; // show the distance to a planet within this range
// What to frame behind the spacecraft at a milestone. Leaving Earth, its direction swings
// round fast for the first hours, so the camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  jupiter: { body: 'jupiter', leadDays: 0 },
  saturn: { body: 'saturn', leadDays: 0 },
};

// Times around "now" at which the path gets extra points, so the line runs
// exactly through the spacecraft however far the camera zooms in.
const FINE_STEPS_DAYS = [0];
for (let k = 0; k <= 21; k++) FINE_STEPS_DAYS.push(2 ** k / 86400, -(2 ** k) / 86400);
FINE_STEPS_DAYS.sort((a, b) => a - b);

const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => {
  const l = len(v);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Scenario: Voyager 1's flight from launch to today, along the trajectory
 * JPL publishes (a bundled copy; refresh it with scripts/fetch-voyager.mjs).
 * The spacecraft can be followed from outside or ridden in first person.
 */
export function createVoyagerScenario({ scene, camera, world, clock, controller, labels, dataUrl = 'data/voyager1.json', modelUrl = 'models/voyager1' }) {
  let voyager = null;
  let view = null;
  let path = null;
  let samples = null; // the path's fixed points: { jd, p (true km), anchors }
  let shown = null; // those points as displayed at scale shownT, scene-frame km
  let shownT = -1;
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
    view = createSpacecraftView({ id: ID, name: 'Voyager 1', color: COLOR, model, magnify: MAGNIFY });
    samples = voyager.times.map((jd) => {
      const planets = heliocentricPositions(jd);
      return { jd, p: voyager.positionKm(jd, planets), anchors: voyager.anchors(planets) };
    });
    shown = samples.map(() => [0, 0, 0]);
    path = createPathLine({ color: COLOR, capacity: samples.length + FINE_STEPS_DAYS.length });
    scene.add(path.line);
    world.addObject({
      id: ID,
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
    labels.add(ID, view);
  }

  function setVisible(on) {
    view.hidden = !on;
    view.group.visible = on;
    path.line.visible = on;
  }

  function pace() {
    autoSpeed = paceSpeed({ nearestKm: voyager.nearest(clock.jd, planetsNow).distanceKm, sunDistanceKm: len(truePos) });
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
    else controller.focus(ID, backdrop ? { dir: backdropDir(backdrop) } : {});
  }

  /** What "the next planet" is right now: the one ahead, or the Sun once both are behind. */
  function planetAhead() {
    if (clock.jd < voyager.events.jupiter.jd + TARGET_LINGER_DAYS) return 'jupiter';
    if (clock.jd < voyager.events.saturn.jd + TARGET_LINGER_DAYS) return 'saturn';
    return 'sun';
  }

  /** A function giving the scene-frame direction the first-person view should face. */
  function lookDirFor(kind) {
    if (kind === 'ahead') {
      return () => {
        const step = 30 / 86400;
        return unit(sub(display(clock.jd + step, world.t), display(clock.jd - step, world.t)));
      };
    }
    const target = kind === 'earth' ? 'earth' : planetAhead();
    facedTarget = target;
    return () => unit(sub(world.positionKm(target), world.positionKm(ID)));
  }

  function setFacing(kind) {
    facing = kind;
    controller.setLook(lookDirFor(kind));
  }

  function drawPath(jd, t, originKm) {
    if (t !== shownT) {
      for (let i = 0; i < samples.length; i++) shown[i] = eclToScene(mapNearPlanets(samples[i].p, t, samples[i].anchors));
      shownT = t;
    }
    path.begin();
    let i = 0;
    for (const offset of FINE_STEPS_DAYS) {
      for (; i < samples.length && samples[i].jd < jd + offset; i++) path.push(shown[i], originKm, samples[i].jd - jd);
      const fine = offset === 0 ? world.positionKm(ID) : display(jd + offset, t, heliocentricPositions(jd + offset));
      path.push(fine, originKm, offset);
    }
    for (; i < samples.length; i++) path.push(shown[i], originKm, samples[i].jd - jd);
    path.end();
  }

  return {
    id: ID,
    name: 'Voyager 1',
    hotkey: 'v',
    color: COLOR,
    /** The scenario's card shows while the spacecraft is in focus. */
    anchor: ID,

    async start() {
      if (!voyager) await load();
      list = milestones(voyager.events, jdFromDate(new Date()));
      setVisible(true);
      facing = 'planet';
      jumpTo(voyager.launchJd, BACKDROP.launch);
    },

    stop() {
      setVisible(false);
      if (controller.focusId === ID) controller.focus('earth');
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

      view.pointDish(world.views.get('earth').group.position.clone().sub(view.group.position));
      // Riding on board, the model would only be in the way.
      const cameraKm = camera.position.distanceTo(view.group.position) * KM_PER_UNIT;
      view.mesh.visible = !(controller.firstPerson && cameraKm < 2 * view.radiusKm);
      if (controller.firstPerson && facing === 'planet' && planetAhead() !== facedTarget) setFacing('planet');

      drawPath(jd, world.t, controller.originKm);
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
          options: [
            { label: ahead === 'sun' ? 'Sun' : BODY_BY_ID[ahead].name, active: facing === 'planet', select: () => setFacing('planet') },
            { label: 'Earth', active: facing === 'earth', select: () => setFacing('earth') },
            { label: 'Ahead', active: facing === 'ahead', select: () => setFacing('ahead') },
          ],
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
        name: 'Voyager 1',
        type: 'Interplanetary probe · NASA/JPL',
        color: COLOR,
        facts: [
          ['Launched', '5 Sep 1977'],
          ['Mass', '722 kg'],
          ['Dish', '3.7 m across'],
          ['Drawn', `${MAGNIFY.toLocaleString('en-US')}× real size`],
        ],
        controls,
        steps: list.map((m) => ({
          label: m.label,
          note: formatDateUTC(dateFromJd(m.jd)),
          current: m === current,
          go: () => jumpTo(m.jumpJd, BACKDROP[m.id]),
        })),
        description: current
          ? current.text
          : 'On the launch pad at Cape Canaveral, waiting for 5 September 1977.',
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
      return rows;
    },
  };
}
