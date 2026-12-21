import * as THREE from 'three';
import {
  createJwstTrack, deployState, paceSpeed, STEPS, MOTIONS, LAUNCH_JD, SEPARATION_JD, currentStep, activeMotion, l2OffsetKm,
} from '../astro/jwst.js';
import { heliocentricPositions, earthHeliocentric } from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { jdFromDate, dateFromJd } from '../astro/time.js';
import { mapHeliocentric, mapNearEarth } from '../scale.js';
import { len, sub, unit } from '../astro/vec3.js';
import { fetchJson } from '../fetchFile.js';
import { loadJwstModel, createJwstRig } from '../scene/jwstModel.js';
import { createPathLine } from '../scene/pathLine.js';
import { FINE_STEPS_DAYS } from '../scene/flightPath.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { formatKm, formatElapsed, formatDateUTC } from '../ui/format.js';
import { createAutoPace, drawnFact } from './common.js';

const ID = 'jwst';
const L2_ID = 'l2';
const COLOR = '#e8b04a';
const DATA_URL = 'data/jwst.json';
const MODEL_URL = 'models/jwst';
const MAGNIFY = 1000; // 21 m across in life; drawn 21 km across so it can be seen at all
const EARTH_DEG_PER_DAY = 360 / 365.256;

const NOW_DOING = {
  solarArray: 'Opening the solar array',
  antenna: 'Swinging out the antenna',
  fwdPallet: 'Lowering the forward pallet',
  aftPallet: 'Lowering the aft pallet',
  tower: 'Extending the tower',
  flap: 'Raising the momentum flap',
  covers: 'Rolling back the covers',
  boomPort: 'Extending the left boom',
  boomStarboard: 'Extending the right boom',
  layer1: 'Tightening layer 1',
  layer2: 'Tightening layer 2',
  layer3: 'Tightening layer 3',
  layer4: 'Tightening layer 4',
  layer5: 'Tightening layer 5',
  smss: 'Deploying the secondary mirror',
  wingPort: 'Unfolding the left mirror wing',
  wingStarboard: 'Unfolding the right mirror wing',
};
const DEPLOY_STEPS = STEPS.filter((s) => MOTIONS.some((m) => m.step === s.id));

/** Rotation about the ecliptic pole (the z axis of ecliptic coordinates). */
const rotZ = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
const longitude = (v) => Math.atan2(v[1], v[0]);

/** An empty object with a label: marks a point in space, such as L2, or holds a model. */
function createMarkerView(id, name, color) {
  const group = new THREE.Group();
  group.name = id;
  return { id, body: { name, color }, group, pickables: [], hidden: true, setTextureSet: async () => {}, update() {} };
}

/** A point offset offKm (geocentric, ecliptic) from Earth, as shown at scale t: scene-frame km. */
function shownNearEarth(offKm, t, planets) {
  const e = mapHeliocentric(planets.earth, t);
  const g = mapNearEarth(offKm, t);
  return eclToScene([e[0] + g[0], e[1] + g[1], e[2] + g[2]]);
}

/**
 * Scenario: the James Webb Space Telescope from separation to L2, unfolding on
 * its real timeline, along the trajectory JPL publishes (a bundled copy;
 * refresh it with scripts/fetch-jwst.mjs).
 */
export function createJwstScenario({ scene, camera, world, clock, controller, labels }) {
  let track = null;
  let rig = null;
  let view = null;
  let l2View = null;
  let path = null;
  let samples = null; // the path's fixed points, turned to a frame that keeps the Sun in one direction
  let geoNow = [0, 0, 0];
  let truePos = [0, 0, 0];
  let journeyRatio = 0; // camera distance in the journey view, as a fraction of journeyDistanceKm()
  let lastT = 0;
  const journey = () => controller.focusId === L2_ID;
  // The clock paces itself (the speed buttons then set how fast); it stops on reaching today, or the end of the data.
  const autoPace = createAutoPace({
    clock,
    speed: () => paceSpeed(clock.jd),
    endJd: () => Math.min(jdFromDate(new Date()), track.end),
    steps: () => STEPS,
  });
  const holder = new THREE.Group(); // the model's metres, magnified, in scene units
  holder.scale.setScalar(MAGNIFY / 1000 / KM_PER_UNIT);

  async function load() {
    const [data, model] = await Promise.all([fetchJson(DATA_URL), loadJwstModel(MODEL_URL)]);
    track = createJwstTrack(data);
    rig = createJwstRig(model);
    holder.add(rig.root);
    view = createMarkerView(ID, 'Webb', COLOR);
    view.group.add(holder);
    // Its shadow on itself: a sphere round the unfolded telescope, from the point the model turns about.
    const [lo, hi] = model.bounds;
    view.modelLight = model.light;
    view.shadowCaster = {
      root: holder,
      centre: new THREE.Vector3(...[0, 1, 2].map((k) => (lo[k] + hi[k]) / 2 - model.origin[k])),
      radius: model.radiusM,
    };
    const radiusKm = (model.radiusM * MAGNIFY) / 1000;

    samples = track.times.map((jd) => {
      return { jd, g: rotZ(track.geoKm(jd), -longitude(earthHeliocentric(jd))) };
    });
    path = createPathLine({ color: COLOR, capacity: samples.length + FINE_STEPS_DAYS.length });
    scene.add(path.line);

    world.addObject({
      id: ID,
      view,
      radiusKm,
      frameDistanceKm: 4 * radiusKm,
      compute(jd, t, planets) {
        geoNow = track.geoKm(Math.max(jd, track.start));
        truePos = [0, 1, 2].map((k) => planets.earth[k] + geoNow[k]);
        return shownNearEarth(geoNow, t, planets);
      },
      trueHeliocentricKm: () => truePos,
    });
    labels.add(ID, view);

    let l2True = [0, 0, 0];
    l2View = createMarkerView(L2_ID, 'L2', '#9aa3b5');
    world.addObject({
      id: L2_ID,
      view: l2View,
      radiusKm: 1,
      frameDistanceKm: 3e5,
      compute(jd, t, planets) {
        const off = l2OffsetKm(planets);
        l2True = [0, 1, 2].map((k) => planets.earth[k] + off[k]);
        return shownNearEarth(off, t, planets);
      },
      trueHeliocentricKm: () => l2True,
    });
    labels.add(L2_ID, l2View);
  }

  function setVisible(on) {
    for (const v of [view, l2View]) {
      v.hidden = !on;
      v.group.visible = on;
    }
    path.line.visible = on;
  }

  // Turns the telescope so its sunshield faces the Sun, line of sight towards ecliptic north.
  const basis = new THREE.Matrix4();
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
  const NORTH = new THREE.Vector3(0, 1, 0);
  function orient() {
    ay.copy(view.group.position).sub(world.views.get('sun').group.position).normalize(); // away from the Sun
    ax.copy(NORTH).addScaledVector(ay, -NORTH.dot(ay));
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0).addScaledVector(ay, -ay.x);
    ax.normalize();
    az.crossVectors(ax, ay);
    holder.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
  }

  /** Scene direction, from the telescope, of a model-frame direction. */
  const modelDir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(holder.quaternion).toArray();

  function closeDir() {
    // Above the cold side, in front and off to one side; just after separation, with Earth behind.
    const d = modelDir(0.75, 0.55, 0.65);
    if (clock.jd > SEPARATION_JD + 0.2) return d;
    const away = unit(sub(world.positionKm(ID), world.positionKm('earth')));
    return unit([0, 1, 2].map((k) => away[k] + 0.7 * d[k]));
  }

  /** The journey view frames Earth and L2 from around L2. */
  function journeyDistanceKm() {
    return 2.6 * len(mapNearEarth([1.5e6, 0, 0], world.t));
  }

  function journeyDir() {
    // From above the ecliptic, turned so Earth (towards the Sun) sits left of L2, clear of the card.
    const s = unit(sub(world.positionKm('sun'), world.positionKm('earth')));
    return unit([0.55 * s[2], 0.83, -0.55 * s[0]]);
  }

  function setCameraView(kind) {
    if (kind === 'journey') {
      journeyRatio = 0;
      controller.focus(L2_ID, { distanceKm: journeyDistanceKm(), dir: journeyDir() });
    } else {
      controller.focus(ID, { dir: closeDir() });
    }
  }

  function jumpTo(jd) {
    clock.jd = jd;
    clock.paused = false;
    world.compute(clock.jd, world.t);
    orient();
    autoPace.start();
    setCameraView(journey() ? 'journey' : 'close');
  }

  function drawPath(jd, t, originKm) {
    const earthScene = world.positionKm('earth');
    // The fixed points, turned to where Earth is now (the world has placed it for jd this frame).
    const lambda = longitude(world.trueHeliocentricKm('earth'));
    const c = Math.cos(lambda), s = Math.sin(lambda);
    const sample = ({ g: [x, y, z] }) => point([x * c - y * s, x * s + y * c, z]);
    const point = (g) => {
      const q = eclToScene(mapNearEarth(g, t));
      return [earthScene[0] + q[0], earthScene[1] + q[1], earthScene[2] + q[2]];
    };
    path.begin();
    let i = 0;
    for (const offset of FINE_STEPS_DAYS) {
      for (; i < samples.length && samples[i].jd < jd + offset; i++) path.push(sample(samples[i]), originKm, samples[i].jd - jd);
      const at = jd + offset;
      if (at < track.start || at > track.end) continue;
      // Turned back by the angle Earth moves round the Sun in `offset` days.
      path.push(point(rotZ(track.geoKm(at), (-offset * EARTH_DEG_PER_DAY * Math.PI) / 180)), originKm, offset);
    }
    for (; i < samples.length; i++) path.push(sample(samples[i]), originKm, samples[i].jd - jd);
    path.end();
  }

  const steps = () => {
    const current = currentStep(clock.jd);
    return STEPS.map((s, i) => ({
      id: s.id,
      label: s.label,
      note: formatDateUTC(dateFromJd(s.jd)),
      current: i === current,
      done: i < current,
      go: () => jumpTo(s.jumpJd),
    }));
  };

  return {
    id: ID,
    name: 'Webb',
    hotkey: 'w',
    color: COLOR,
    /** The scenario's card shows while the telescope (or L2) is in focus. */
    anchor: ID,
    ownObjects: [L2_ID],

    async start() {
      if (!track) await load();
      setVisible(true);
      if (journey()) controller.focus(ID, { instant: true });
      jumpTo(SEPARATION_JD);
    },

    stop() {
      autoPace.stop();
      setVisible(false);
      if (controller.focusId === ID || controller.focusId === L2_ID) controller.focus('earth');
    },

    update({ jd }) {
      autoPace.update(jd);
      orient();
      rig.pose(deployState(jd));
      drawPath(jd, world.t, controller.originKm);

      // Switching scale, the journey view keeps Earth and L2 framed as they were.
      if (journey() && !controller.isFlying()) {
        const want = journeyDistanceKm();
        if (world.t !== lastT && journeyRatio > 0) camera.position.setLength((journeyRatio * want) / KM_PER_UNIT);
        journeyRatio = controller.distanceKm() / want;
      }
      lastT = world.t;
    },

    cardKey() {
      return [currentStep(clock.jd), journey(), autoPace.key, activeMotion(clock.jd)?.key ?? ''].join('|');
    },

    card() {
      const current = currentStep(clock.jd);
      return {
        name: 'James Webb Space Telescope',
        type: 'Infrared observatory · NASA, ESA, CSA',
        color: COLOR,
        facts: [
          ['Launched', '25 Dec 2021 · Ariane 5'],
          ['Mirror', '6.5 m · 18 segments'],
          ['Sunshield', '21 × 14 m · 5 layers'],
          drawnFact(MAGNIFY),
        ],
        controls: [
          {
            label: 'View',
            options: [
              { label: 'Close-up', active: controller.focusId === ID, select: () => setCameraView('close') },
              { label: 'Journey', active: journey(), select: () => setCameraView('journey') },
            ],
          },
          autoPace.control(),
        ],
        steps: steps(),
        description: current >= 0 ? STEPS[current].text : 'Folded inside the nose of an Ariane 5 at Kourou, French Guiana.',
      };
    },

    liveRows() {
      const jd = clock.jd;
      const planets = heliocentricPositions(jd);
      const moving = activeMotion(jd);
      const done = DEPLOY_STEPS.filter((s) => jd >= s.endJd).length;
      const rows = [
        ['Mission time', jd >= LAUNCH_JD ? formatElapsed(jd - LAUNCH_JD) : 'Not yet launched'],
        ['Deployed', moving ? NOW_DOING[moving.key] : `${done} of ${DEPLOY_STEPS.length} steps`],
        ['From Earth', formatKm(len(geoNow))],
        ['From L2', formatKm(len(sub(geoNow, l2OffsetKm(planets))))],
        ['Speed', `${len(track.velocityKmS(jd)).toFixed(2)} km/s`],
      ];
      return rows;
    },
  };
}
