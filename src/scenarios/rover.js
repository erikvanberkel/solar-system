import * as THREE from 'three';
import { currentMilestone, milestoneSlow } from '../astro/flight.js';
import { eclToScene } from '../astro/frames.js';
import { createRover, milestones } from '../astro/rover.js';
import { bodyPointKm, localFrame, MARS } from '../astro/marsFixed.js';
import { jdFromDate } from '../astro/time.js';
import { dot, len, sub } from '../astro/vec3.js';
import { createSurfaceCamera } from '../camera/surface.js';
import { fetchJson } from '../fetchFile.js';
import { fetchCraterGround } from '../scene/craterGround.js';
import { createFlightPath } from '../scene/flightPath.js';
import { createRoverView } from '../scene/roverView.js';
import { createSmoothLine } from '../scene/smoothLine.js';
import { loadSpacecraftModel } from '../scene/spacecraft.js';
import { createModelLight } from '../scene/modelShadow.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { formatKm, formatAu, formatLightTime, formatElapsed, formatCountdown, formatThousands } from '../ui/format.js';
import {
  createAutoPace, createCameraHold, cameraAboard, setCraftVisible, viewControl, facingControl,
  milestoneSteps, backdropDir, travelDir, lookToward,
} from './common.js';
import { createLightHold } from './lightHold.js';

const RAD = Math.PI / 180;
const CRUISE_MAGNIFY = 1000; // on the way, the craft is drawn this many times larger than life, like the other spacecraft
const REAL_WITHIN_KM = 0.1; // on the ground, the rover is real size from this close ...
const MAX_MAGNIFY = 200; // ... and grows with the camera's distance beyond it, to this at the most
const ROUTE_ABOVE_M = 1; // the route is drawn this far above the ground
const SLOPE_OVER_M = 10; // the rover leans with the ground's slope over this far either side of it
const GROUND_WITHIN_KM = 150; // the camera is kept above the ground within this of the rover
const SKY_KM = [30, 300]; // Mars's glow fades out as the camera comes down from the far to the near of these
const ARRIVAL_TILT = 40 * RAD; // a flight to the rover comes in this far from straight overhead
const KM_PER_DEG = (Math.PI * MARS.equatorialKm) / 180;

// The route: bright where the rover has driven, faint ahead of it.
const ROUTE_SHADE = /* glsl */ `
  alpha *= vAhead > 0.0 ? 0.3 : 1.0;
`;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const twoDigits = (n) => String(n).padStart(2, '0');

/**
 * Scenario: a Mars rover from its launch to its latest drive. It flies to Mars
 * along the trajectory JPL publishes, lands, and then drives its real route,
 * sol by sol, over the ground of its crater set into Mars's globe. It can be
 * followed from outside or ridden in first person. `mission` is what sets one
 * rover apart from the other (see curiosity.js and perseverance.js):
 * - id, name, hotkey, color, dataUrl, modelUrl, and crater, the bundled ground
 *   it drives on ('gale', 'jezero');
 * - mastM, the height of its mast: where the view on board looks from;
 * - type, facts and waiting: the card's heading, its facts, and its text
 *   before launch;
 * - milestones: its steps (see milestones in src/astro/rover.js);
 * - backdrop: what to frame behind the craft at each step on the way to Mars,
 *   by its id (see backdropDir). On the ground the camera comes in from the
 *   Sun's side.
 *
 * While the clock runs fast on the ground, the date moves a sol at a time and
 * the light is held at mid-afternoon (see lightHold.js). `store` is the
 * texture store, for the ground's pictures.
 */
export function createRoverScenario({ scene, camera, world, clock, controller, labels, store }, mission) {
  const { id, name, color, mastM } = mission;
  const mars = () => world.views.get('mars');
  let rover = null;
  let view = null;
  let path = null; // the flight to Mars
  let route = null; // the drive, a line in the ground's group
  let ground = null; // the crater's ground, while the scenario runs
  const light = createModelLight(); // one light for the rover, the craft that flew it and the ground it stands on
  let heightM = () => 0; // its height at a latitude and longitude, kept once it has been read
  let hold = null; // the light at the rover
  let list = [];
  let facing = 'ahead';
  // As the world last worked them out.
  const state = { planets: null, truePos: [0, 0, 0], driveJd: 0, smooth: false };
  // The rover's stand this frame: its mast point and the vertical there (Mars's body frame), and its heading (scene frame).
  const stand = { bodyKm: [0, 0, 0], upBody: [0, 0, 1] };
  const upScene = new THREE.Vector3(0, 1, 0);
  const forwardScene = new THREE.Vector3(0, 0, 1);
  const marsTurn = new THREE.Quaternion(); // Mars's body frame to the scene's
  const lastTurn = new THREE.Quaternion();
  const spin = new THREE.Quaternion(); // Mars's turn since the last frame
  let turnKnown = false;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  const surface = createSurfaceCamera({ camera, controller, id });
  const onGround = (jd) => rover.onGround(jd);
  const driveJd = () => hold.timeJd(clock.jd);
  const autoPace = createAutoPace({
    clock,
    speed: () => rover.paceSpeed({
      jd: clock.jd,
      driveJd: driveJd(),
      nearest: rover.flight.nearest(Math.min(clock.jd, rover.landingJd), state.planets),
      slowTo: milestoneSlow(list, driveJd()),
    }),
    endJd: () => Math.min(jdFromDate(new Date()), rover.endJd),
    steps: () => list,
    jd: () => driveJd(),
  });
  const cameraHold = createCameraHold({ clock, controller });

  /** The rover's size on the ground for a camera `km` away: real up close, larger from afar so it can still be seen. */
  const groundMagnify = (km) => clamp(km / REAL_WITHIN_KM, 1, MAX_MAGNIFY);

  /** A place (Mars's body frame, km) as latitude and longitude in degrees, the longitude from 0 to 360. */
  function latLon(p) {
    const lat = Math.atan2(p[1] / MARS.polarKm, Math.hypot(p[0], p[2]) / MARS.equatorialKm) / RAD;
    const lon = Math.atan2(-p[2], p[0]) / RAD;
    return [lat, lon < 0 ? lon + 360 : lon];
  }

  /** The ground's height above the rover's mast point, along the vertical there, under a camera `offsetKm` from it (scene frame). */
  function groundAboveKm(offsetKm) {
    if (len(offsetKm) > GROUND_WITHIN_KM) return -Infinity;
    v.fromArray(offsetKm).applyQuaternion(quat.copy(marsTurn).invert());
    const [lat, lon] = latLon([stand.bodyKm[0] + v.x, stand.bodyKm[1] + v.y, stand.bodyKm[2] + v.z]);
    return dot(sub(bodyPointKm(lat, lon, heightM(lat, lon) / 1000), stand.bodyKm), stand.upBody);
  }

  function buildRoute() {
    const { path: points, pathAlongM } = rover.drive.route;
    const n = pathAlongM.length;
    const line = createSmoothLine({ capacity: n, color, opacity: 0.9, widthPx: 1.6, floats: ['ahead'], shade: ROUTE_SHADE });
    for (let i = 0; i < n; i++) {
      const lat = points[2 * i], lon = points[2 * i + 1];
      const p = bodyPointKm(lat, lon, (heightM(lat, lon) + ROUTE_ABOVE_M) / 1000);
      for (let k = 0; k < 3; k++) line.positions[3 * i + k] = p[k] - ground.patchCentreKm[k];
    }
    line.mesh.name = `${id} route`;
    return { line, alongM: pathAlongM, drivenM: null };
  }

  /** Marks the route as driven up to `drivenM` along it. */
  function drawRoute(drivenM) {
    if (route.drivenM === drivenM) return;
    route.drivenM = drivenM;
    const ahead = route.line.values.ahead;
    for (let i = 0; i < ahead.length; i++) ahead[i] = route.alongM[i] - drivenM;
    route.line.commit(ahead.length);
  }

  /** Reads the flight and the models, for `build`. */
  const readCraft = () => Promise.all([
    fetchJson(mission.dataUrl), loadSpacecraftModel(mission.modelUrl, light), loadSpacecraftModel('models/cruise', light),
  ]);

  function build([data, model, cruiseModel]) {
    rover = createRover(data, { groundM: (lat, lon) => heightM(lat, lon), mastM });
    hold = createLightHold({ site: rover.site });
    view = createRoverView({ id, name, color, model, cruiseModel, mastM });
    view.setMagnify(CRUISE_MAGNIFY);
    // Mars's detailed map comes and goes with the rover's focus, as it does with Mars's own.
    view.setTextureSet = (set) => mars().setTextureSet(set);
    // The flight ends at the landing: where its track would coast on past Mars is not part of the path.
    path = createFlightPath({ flight: rover.flight, color, shows: (jd) => jd <= rover.landingJd });
    scene.add(path.line);
    const realRadiusKm = model.radiusM / 1000;
    world.addObject({
      id,
      view,
      get radiusKm() {
        return 1.1 * (view.phase === 'ground' ? realRadiusKm : view.radiusKm);
      },
      get frameDistanceKm() {
        return view.phase === 'ground' ? 0.03 : 4 * view.radiusKm;
      },
      compute(jd, t, planets) {
        const at = { driveJd: hold.timeJd(jd), smooth: hold.holding };
        Object.assign(state, at, { planets, truePos: rover.positionKm(jd, planets, at) });
        return eclToScene(rover.shownKm(jd, t, planets, at));
      },
      trueHeliocentricKm: () => state.truePos,
      standsOn: () => (view.phase === 'ground' ? 'mars' : null),
      // On the ground a flight to the rover comes down from above, on the Sun's side, never up through the ground.
      arrivalDir(towardSun) {
        if (view.phase !== 'ground') return null;
        v.fromArray(towardSun).addScaledVector(upScene, -upScene.dot(v));
        if (v.lengthSq() < 1e-8) return upScene.toArray();
        return v.normalize().multiplyScalar(Math.sin(ARRIVAL_TILT)).addScaledVector(upScene, Math.cos(ARRIVAL_TILT)).toArray();
      },
    });
    labels.add(id, view);
  }

  /** Reads the crater's ground. Done at every start: the ground is let go of when the scenario stops. */
  async function readGround() {
    const read = await fetchCraterGround(store, mission.crater, light);
    await read.load();
    return read;
  }

  /** Sets the ground into Mars. */
  function layGround(laid) {
    ground = laid;
    heightM = laid.heightM;
    mars().spin.add(ground.group);
    mars().setHole(ground.hole);
  }

  /** Works out where the rover stands and how Mars is turned, for the world as it was last placed. */
  function takeStand(jd) {
    mars().spin.getWorldQuaternion(marsTurn);
    spin.copy(marsTurn).multiply(quat.copy(lastTurn).invert());
    if (!turnKnown) spin.identity();
    lastTurn.copy(marsTurn);
    turnKnown = true;

    const at = { smooth: state.smooth };
    const place = rover.drive.placeAt(Math.max(state.driveJd, rover.landingJd), at);
    const frame = localFrame(place.latDeg, place.lonDeg);
    stand.bodyKm = rover.surfaceBodyKm(Math.max(state.driveJd, rover.landingJd), at);
    stand.upBody = frame.up;
    upScene.fromArray(frame.up).applyQuaternion(marsTurn);
    if (!onGround(jd)) return;

    // Facing along its route, leaning with the ground under it.
    const h = place.headingDeg * RAD;
    forwardScene.fromArray(frame.north).multiplyScalar(Math.cos(h)).addScaledVector(w.fromArray(frame.east), Math.sin(h)).applyQuaternion(marsTurn);
    const dLat = SLOPE_OVER_M / 1000 / KM_PER_DEG, dLon = dLat / Math.cos(place.latDeg * RAD);
    const rise = (lat, lon) => heightM(lat, lon) / (2 * SLOPE_OVER_M);
    const north = rise(place.latDeg + dLat, place.lonDeg) - rise(place.latDeg - dLat, place.lonDeg);
    const east = rise(place.latDeg, place.lonDeg + dLon) - rise(place.latDeg, place.lonDeg - dLon);
    v.fromArray(frame.up).addScaledVector(w.fromArray(frame.north), -north).addScaledVector(w.fromArray(frame.east), -east);
    view.place(v.applyQuaternion(marsTurn), forwardScene);
    drawRoute(place.alongM);
  }

  /** How far the camera is from the rover, km. */
  const cameraDistanceKm = () => camera.position.distanceTo(view.group.position) * KM_PER_UNIT;

  /**
   * Moves the clock, recomputes the world for it and brings the camera to the
   * rover, with a `backdrop` (see backdropDir) behind it if given. The clock
   * waits for the camera to arrive. On board, the view stays on board.
   */
  function jumpTo(jd, backdrop) {
    clock.jd = jd;
    hold.reset(jd);
    world.compute(clock.jd, world.t);
    view.setPhase(onGround(jd) ? 'ground' : 'cruise');
    turnKnown = false;
    autoPace.start();
    cameraHold.hold();
    if (controller.firstPerson) setFacing(facing);
    else controller.focus(id, backdrop && !onGround(jd) ? { dir: backdropDir(clock.jd, backdrop, rover.positionKm) } : {});
  }

  /** A function giving the scene-frame direction the first-person view should face: 'ahead' or a body. */
  function lookDirFor(kind) {
    if (kind !== 'ahead') return lookToward({ world, camera }, id, kind);
    const flying = () => travelDir((jd) => rover.shownKm(jd, world.t), clock.jd);
    return () => (onGround(clock.jd) ? forwardScene.toArray() : flying());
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
    /** The scenario's card shows while the rover is in focus. */
    anchor: id,

    /** Waits for the flight, the models and the crater's ground: the rover is on its ground from its first frame. */
    async start() {
      const reading = readGround();
      let craft;
      try {
        [, craft] = await Promise.all([reading, rover ? null : readCraft()]);
      } catch (err) {
        (await reading.catch(() => null))?.release(); // read, but not to be used
        throw err;
      }
      layGround(await reading);
      if (craft) build(craft);
      route ??= buildRoute();
      ground.group.add(route.line.mesh);
      list = milestones(rover, mission.milestones);
      setCraftVisible(view, path.line, true);
      facing = 'ahead';
      jumpTo(rover.launchJd, mission.backdrop.launch);
    },

    stop() {
      autoPace.stop();
      setCraftVisible(view, path.line, false);
      cameraHold.release();
      surface.release();
      mars().atmosphere?.setStrength(1);
      mars().setHole(null);
      ground.release();
      ground = null;
      if (controller.focusId === id) controller.focus('mars');
    },

    /** While the clock runs fast on the ground, the date moves a sol at a time (see lightHold.js). */
    steerClock(clockToSteer) {
      hold.steer(clockToSteer);
    },

    update({ jd, dt, viewportWidthPx: widthPx, viewportHeightPx: heightPx }) {
      cameraHold.update();
      autoPace.update(driveJd());
      const landed = onGround(jd);
      if (landed !== (view.phase === 'ground')) view.setPhase(landed ? 'ground' : 'cruise');
      takeStand(jd);

      const aboard = cameraAboard(view, camera, controller);
      const distanceKm = cameraDistanceKm();
      if (landed) {
        view.setMagnify(groundMagnify(distanceKm));
        surface.update({ dt, upDir: upScene.toArray(), spin, planetRadiusKm: MARS.equatorialKm, groundAboveKm, kmPerUnit: KM_PER_UNIT });
      } else {
        // Coming down, the craft shrinks to fit between itself and the ground: it lands the size the rover is drawn.
        const aboveM = 1000 * (len(sub(state.truePos, state.planets.mars)) - len(stand.bodyKm));
        view.setMagnify(clamp(aboveM / 5, groundMagnify(distanceKm), CRUISE_MAGNIFY));
        surface.release();
        // The cruise stage and its solar cells face the Sun; through the air, the heat shield goes first.
        if (jd < rover.entryJd) view.pointAt(v.copy(world.views.get('sun').group.position).sub(view.group.position));
        else view.pointAt(v.fromArray(travelDir((at) => rover.shownKm(at, world.t), jd)).negate());
      }
      // Riding on board, the model would only be in the way.
      view.mesh.visible = !aboard;
      route.line.mesh.visible = landed;
      // From down in the crater the sky is black: Mars's glow, drawn round the globe, is for seeing it from space.
      const t = clamp((Math.log(distanceKm) - Math.log(SKY_KM[0])) / (Math.log(SKY_KM[1]) - Math.log(SKY_KM[0])), 0, 1);
      mars().atmosphere?.setStrength(landed ? t : 1);

      path.line.visible = !landed;
      if (!landed) path.draw(jd, world.t, controller.originKm, world.positionKm(id), { camera, widthPx, heightPx });
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [currentMilestone(list, driveJd())?.id, controller.firstPerson, facing, autoPace.key, onGround(clock.jd)].join('|');
    },

    card() {
      const landed = onGround(clock.jd);
      const current = currentMilestone(list, driveJd());
      const controls = [viewControl(controller, id, () => lookDirFor(facing))];
      if (controller.firstPerson) {
        const facings = [['ahead', 'Ahead'], ['sun', 'Sun'], ['earth', 'Earth']];
        controls.push(facingControl(landed ? facings : [...facings, ['mars', 'Mars']], facing, setFacing));
      }
      controls.push(autoPace.control());
      const facts = [...mission.facts, ['Descent', 'Its last minutes are bent to end on the drawn landing site']];
      if (landed) facts.push(['Light', 'Held at mid-afternoon while the clock runs faster than an hour a second']);
      if (landed && controller.firstPerson) facts.push(['Ground', 'Soft up close: its picture has about 2.5 m to a dot']);
      return {
        name,
        type: mission.type,
        color,
        facts,
        controls,
        steps: milestoneSteps(list, current, (m) => jumpTo(m.jumpJd, mission.backdrop[m.id])),
        description: current ? current.text : mission.waiting,
      };
    },

    liveRows() {
      const jd = clock.jd;
      const dEarth = len(sub(state.truePos, world.trueHeliocentricKm('earth')));
      const fromEarth = [['From Earth', `${formatKm(dEarth)} · ${formatAu(dEarth)}`], ['Signal takes', formatLightTime(dEarth)]];
      if (onGround(jd)) {
        const now = rover.liveNumbers(jd, state.driveJd);
        const minutes = Math.floor(now.lmst * 60);
        const m = view.magnify;
        const rows = [
          ['Sol', formatThousands(now.sol)],
          ['Local time at the rover', `${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`],
          ['Driven so far', `${now.odometerKm.toFixed(2)} km`],
          ['Height', `${formatThousands(now.elevM)} m from Mars's mean level`],
          ['Climbed since landing', `${formatThousands(now.climbedM)} m`],
          ...fromEarth,
          ['Drawn', m < 1.05 ? 'Real size' : `${m < 10 ? m.toFixed(1) : Math.round(m)}× real size`],
        ];
        if (state.driveJd >= rover.endJd) rows.push(['Route', 'This is its latest drive on record']);
        return rows;
      }
      const flown = Math.max(jd, rover.launchJd);
      const dSun = len(state.truePos);
      const dMars = len(sub(state.truePos, world.trueHeliocentricKm('mars')));
      return [
        ['Mission time', jd >= rover.launchJd ? formatElapsed(jd - rover.launchJd) : 'Not yet launched'],
        ['From Sun', `${formatKm(dSun)} · ${formatAu(dSun)}`],
        ['Speed', `${rover.flight.speedKmS(flown).toFixed(1)} km/s`],
        ['From Mars', formatKm(dMars)],
        ...fromEarth,
        ['Next stop', `Mars · ${formatCountdown(rover.landingJd - jd)}`],
        ['Drawn', `${formatThousands(view.magnify)}× real size`],
      ];
    },
  };
}
