import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createFlight, advanceFlight, sampleFlight, arrivalDirection, pushOutside, easeInOutCubic } from './flight.js';
import { MAX_FRAME_DT } from '../astro/time.js';
import { len, sub } from '../astro/vec3.js';
import { isClick, shouldFocusOnClick } from './input.js';
import { cameraDistanceAfterScaleStep, remapHeliocentric } from '../scale.js';
import { KM_PER_UNIT } from '../scene/units.js';

const OVERVIEW_ELEVATION = (35 * Math.PI) / 180;
const DEFAULT_FOV = 45;
const FIRST_PERSON_SECONDS = 1.2; // gliding into and out of the first-person view
const TURN_SECONDS = 0.8; // turning to face a new target
const MAX_ELEVATION = 1.55;

/**
 * Orbit camera around the focused body (always at the scene origin thanks to
 * the floating origin), smooth flights between bodies, overview framing,
 * click-to-focus picking and scale-switch distance handling. It also offers a
 * first-person view: the camera sits at the focus point and looks outward.
 * `pickExtra(clientX, clientY) → id | null`, if given, is asked what else a
 * click points at (a small moon's dot): it is taken when the click hits no
 * body, or when it is in front of the body hit.
 */
export function createCameraController({ camera, domElement, world, onFocusChange, onArrive, pickExtra }) {
  const controls = new OrbitControls(camera, domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.5;
  controls.zoomSpeed = 2.5;
  controls.target.set(0, 0, 0);

  let focusId = 'earth';
  let flight = null;
  let flightTargetId = null;
  let flightFramesSystem = false; // overview flights frame the system, others the body
  let originKm = [0, 0, 0];

  let director = null; // while a guided tour runs: gives each frame's camera (see direct)

  // First-person state: { blend 0…1, target 0|1, orbitPos, orbitQuat, yaw, pitch, fov, lookDir, turn, turnFrom }.
  let fp = null;
  const fpQuat = new THREE.Quaternion();
  const fpForward = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const lookMatrix = new THREE.Matrix4();
  const ZERO = new THREE.Vector3();
  const SCENE_UP = new THREE.Vector3(0, 1, 0);
  // The camera's up: scene +Y, unless something standing on a planet sets its own (setUp).
  const up = new THREE.Vector3(0, 1, 0);
  const fromUp = new THREE.Quaternion(); // turns that up onto scene +Y
  const toUp = new THREE.Quaternion();
  const lookDirUp = new THREE.Vector3();

  /** Sets fpForward and fpQuat: the look target's direction plus the user's drag offsets. */
  function firstPersonOrientation() {
    // Worked out with the camera's up as +Y, then turned back.
    const d = lookDirUp.fromArray(fp.lookDir()).applyQuaternion(fromUp);
    const az = Math.atan2(d.x, d.z) + fp.yaw;
    const el0 = Math.asin(Math.max(-1, Math.min(1, d.y)));
    const el = Math.max(-MAX_ELEVATION, Math.min(MAX_ELEVATION, el0 + fp.pitch));
    fp.pitch = el - el0;
    fpForward.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).applyQuaternion(toUp);
    fpQuat.setFromRotationMatrix(lookMatrix.lookAt(ZERO, fpForward, up));
  }

  /**
   * Sets the camera's up (a unit vector, scene frame): the local vertical, for
   * a camera standing on a planet. Orbiting, flights and the first-person view
   * all keep to it until it is set back to [0, 1, 0].
   */
  function setUp(dir) {
    if (up.x === dir[0] && up.y === dir[1] && up.z === dir[2]) return;
    up.fromArray(dir);
    camera.up.copy(up);
    fromUp.setFromUnitVectors(up, SCENE_UP);
    toUp.copy(fromUp).invert();
    // OrbitControls keeps these two from the up it was made with.
    controls._quat.copy(fromUp);
    controls._quatInverse.copy(toUp);
  }

  /**
   * Glides into (or out of) the first-person view of the focused object.
   * lookDir() returns the scene-frame unit vector to face; dragging looks
   * around from there and the wheel zooms the lens.
   */
  function setFirstPerson(on, { lookDir } = {}) {
    if (on) {
      if (flight || !lookDir) return;
      if (fp) {
        fp.target = 1;
        return;
      }
      fp = {
        blend: 0, target: 1, orbitPos: camera.position.clone(), orbitQuat: camera.quaternion.clone(),
        yaw: 0, pitch: 0, fov: DEFAULT_FOV, lookDir, turn: 1, turnFrom: new THREE.Quaternion(),
      };
      controls.enabled = false;
    } else if (fp && fp.target === 1) {
      // Pull straight back along the line of sight to the usual framing distance.
      firstPersonOrientation();
      fp.orbitPos.copy(fpForward).multiplyScalar(-world.frameDistanceKm(focusId) / KM_PER_UNIT);
      fp.orbitQuat.copy(fpQuat);
      fp.target = 0;
    }
  }

  /** Turns the first-person view to face a new target. */
  function setLook(lookDir) {
    if (!fp) return;
    fp.turnFrom.copy(camera.quaternion);
    fp.turn = 0;
    fp.lookDir = lookDir;
    fp.yaw = 0;
    fp.pitch = 0;
  }

  /** Drops out of first-person at once, e.g. when a flight to another body starts. */
  function leaveFirstPersonNow() {
    firstPersonOrientation();
    camera.position.copy(fpForward).multiplyScalar(-world.frameDistanceKm(focusId) / KM_PER_UNIT);
    camera.up.copy(up);
    camera.lookAt(0, 0, 0);
    fp = null;
  }

  function updateFov(dt) {
    const want = fp && fp.target === 1 ? fp.fov : DEFAULT_FOV;
    if (Math.abs(camera.fov - want) < 1e-3) return;
    camera.fov += (want - camera.fov) * (1 - Math.exp(-Math.min(dt, MAX_FRAME_DT) * 8));
    camera.updateProjectionMatrix();
  }

  function updateFirstPerson(dt) {
    originKm = [...world.positionKm(focusId)];
    const step = Math.min(dt, MAX_FRAME_DT);
    fp.blend = fp.target > fp.blend ? Math.min(1, fp.blend + step / FIRST_PERSON_SECONDS) : Math.max(0, fp.blend - step / FIRST_PERSON_SECONDS);
    firstPersonOrientation();
    if (fp.turn < 1) {
      fp.turn = Math.min(1, fp.turn + step / TURN_SECONDS);
      fpQuat.copy(tmpQuat.copy(fp.turnFrom).slerp(fpQuat, easeInOutCubic(fp.turn)));
    }
    const e = easeInOutCubic(fp.blend);
    camera.position.copy(fp.orbitPos).multiplyScalar(1 - e);
    camera.quaternion.copy(fp.orbitQuat).slerp(fpQuat, e);
    if (fp.target === 0 && fp.blend === 0) {
      camera.up.copy(up);
      camera.lookAt(0, 0, 0);
      fp = null;
      setLimits();
      controls.enabled = true;
      controls.update();
    }
  }

  /**
   * Hands the camera over: `poseNow()`, called each frame once the world is worked
   * out, gives where it stands and looks, as { focus, at, look, up, fov }: `at` in
   * km from the body in focus, `look` and `up` unit vectors, `fov` in degrees.
   * Dragging, zooming and clicking do nothing meanwhile. direct(null) takes the
   * camera back; focus() then says where to.
   */
  function direct(poseNow) {
    director = poseNow;
    flight = null;
    fp = null;
    controls.enabled = !director;
    if (director) return;
    camera.up.copy(up);
    setFov(DEFAULT_FOV);
  }

  function setFov(fov) {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function updateDirected() {
    const pose = director();
    focusId = pose.focus;
    originKm = [...world.positionKm(focusId)];
    camera.position.fromArray(pose.at).divideScalar(KM_PER_UNIT);
    camera.up.fromArray(pose.up);
    fpForward.fromArray(pose.look);
    camera.quaternion.setFromRotationMatrix(lookMatrix.lookAt(ZERO, fpForward, camera.up));
    setFov(pose.fov);
  }

  const distanceKm = () => camera.position.length() * KM_PER_UNIT;
  const currentDir = () => camera.position.clone().normalize().toArray();

  function setLimits() {
    controls.minDistance = (1.05 * world.radiusKm(focusId)) / KM_PER_UNIT;
    controls.maxDistance = (3 * world.extentKm()) / KM_PER_UNIT;
  }

  function placeCamera(dir, dKm) {
    camera.position.set(dir[0], dir[1], dir[2]).multiplyScalar(dKm / KM_PER_UNIT);
    camera.up.copy(up);
    camera.lookAt(0, 0, 0);
  }

  function arrivalDirFor(id) {
    const target = world.positionKm(id);
    if (id === 'sun') {
      // Approach the Sun from where the camera is, so the flight never crosses it.
      const p = camera.position;
      const cam = [originKm[0] + p.x * KM_PER_UNIT, originKm[1] + p.y * KM_PER_UNIT, originKm[2] + p.z * KM_PER_UNIT];
      const v = sub(cam, target);
      const l = len(v);
      return l > 1 ? [v[0] / l, v[1] / l, v[2] / l] : currentDir();
    }
    const toSun = sub(world.positionKm('sun'), target);
    const l = len(toSun);
    const sunward = [toSun[0] / l, toSun[1] / l, toSun[2] / l];
    return world.arrivalDir?.(id, sunward) ?? arrivalDirection(sunward);
  }

  function focus(id, { instant = false, distanceKm: toDistance, dir, framesSystem = false } = {}) {
    if (fp) leaveFirstPersonNow();
    toDistance ??= world.frameDistanceKm(id);
    const toDir = dir ?? arrivalDirFor(id);
    const target = world.positionKm(id);
    if (instant) {
      flight = null;
      focusId = id;
      originKm = [...target];
      placeCamera(toDir, toDistance);
      setLimits();
      controls.enabled = true;
      controls.update();
      onFocusChange?.(id);
      onArrive?.(id);
      return;
    }
    const from = flight
      ? sampleFlight(flight, world.positionKm(flightTargetId))
      : { originKm, distanceKm: distanceKm(), dir: currentDir() };
    flight = createFlight({ from, toDistanceKm: toDistance, toDir, separationKm: Math.max(1, len(sub(target, from.originKm))) });
    flightTargetId = id;
    flightFramesSystem = framesSystem;
    focusId = id;
    controls.enabled = false;
    onFocusChange?.(id);
  }

  function overview() {
    const d = currentDir();
    const az = Math.atan2(d[2], d[0]);
    const c = Math.cos(OVERVIEW_ELEVATION);
    focus('sun', {
      distanceKm: 2.2 * world.extentKm(),
      dir: [c * Math.cos(az), Math.sin(OVERVIEW_ELEVATION), c * Math.sin(az)],
      framesSystem: true,
    });
  }

  function update(dt) {
    if (director) {
      updateDirected();
      return;
    }
    updateFov(dt);
    if (fp) {
      updateFirstPerson(dt);
      return;
    }
    if (flight) {
      advanceFlight(flight, dt);
      const s = sampleFlight(flight, world.positionKm(flightTargetId));
      originKm = s.originKm;
      // Bend around bodies: keep the camera at least 1.1 radii from every body.
      const cam = [0, 1, 2].map((i) => originKm[i] + s.dir[i] * s.distanceKm);
      const spheres = [...world.views.keys()].map((id) => ({ centerKm: world.positionKm(id), radiusKm: world.radiusKm(id) }));
      const p = pushOutside(cam, spheres, 1.1, world.positionKm(flightTargetId));
      camera.position.set(
        (p[0] - originKm[0]) / KM_PER_UNIT,
        (p[1] - originKm[1]) / KM_PER_UNIT,
        (p[2] - originKm[2]) / KM_PER_UNIT,
      );
      camera.up.copy(up);
      camera.lookAt(0, 0, 0);
      if (s.done) {
        flight = null;
        setLimits();
        controls.enabled = true;
        controls.update();
        onArrive?.(flightTargetId);
      }
      return;
    }
    originKm = [...world.positionKm(focusId)];
    setLimits();
    controls.update();
  }

  function applyScaleStep(step) {
    if (director) return; // its camera is worked out for the scale of the moment
    const d = distanceKm();
    const next = cameraDistanceAfterScaleStep({ distanceKm: d, ...step });
    const factor = next / d;
    if (flight) {
      const extentRatio = step.extentAfter / step.extentBefore;
      // The departure point was mapped at the old scale; move it to the new one.
      flight.from.originKm = remapHeliocentric(flight.from.originKm, step.tBefore, step.tAfter);
      flight.from.distanceKm *= factor;
      flight.toDistanceKm *= flightFramesSystem ? extentRatio : step.focusRadiusAfter / step.focusRadiusBefore;
      flight.separationKm *= extentRatio;
    } else {
      camera.position.multiplyScalar(factor);
      setLimits();
    }
  }

  // Picking: a press that barely moved is a click; a drag only rotates.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const extraAt = new THREE.Vector3();
  function bodyHit(clientX, clientY) {
    const rect = domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const objects = [...world.views.values()].flatMap((v) => v.pickables);
    return raycaster.intersectObjects(objects, false)[0] ?? null;
  }
  /** What a click lands on: the body hit, or what pickExtra offers if that is nearer the eye. */
  function pickClick(clientX, clientY) {
    const hit = bodyHit(clientX, clientY);
    const body = hit ? hit.object.userData.bodyId : null;
    const extra = pickExtra?.(clientX, clientY) ?? null;
    if (!hit || !extra) return body ?? extra;
    const p = sub(world.positionKm(extra), originKm);
    extraAt.set(p[0], p[1], p[2]).divideScalar(KM_PER_UNIT);
    return camera.position.distanceTo(extraAt) < hit.distance ? extra : body;
  }

  let down = null;
  let last = null;
  domElement.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    last = { x: e.clientX, y: e.clientY };
  });
  // First-person: dragging pulls the sky along with the pointer, the wheel zooms the lens.
  domElement.addEventListener('pointermove', (e) => {
    if (!fp || fp.target !== 1 || !last || !(e.buttons & 1)) return;
    const radPerPx = ((camera.fov * Math.PI) / 180) / domElement.clientHeight;
    fp.yaw += (e.clientX - last.x) * radPerPx;
    fp.pitch += (e.clientY - last.y) * radPerPx;
    last = { x: e.clientX, y: e.clientY };
  });
  domElement.addEventListener(
    'wheel',
    (e) => {
      if (!fp || fp.target !== 1) return;
      e.preventDefault();
      fp.fov = Math.min(75, Math.max(1.5, fp.fov * Math.exp(e.deltaY * 0.001)));
    },
    { passive: false },
  );
  domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const click = isClick(down, { x: e.clientX, y: e.clientY });
    down = null;
    if (!click || director) return;
    const id = pickClick(e.clientX, e.clientY);
    if (shouldFocusOnClick({ id, focusId, cameraDistanceKm: distanceKm(), frameDistanceKm: id ? world.frameDistanceKm(id) : 0 })) {
      focus(id);
    }
  });

  return {
    get focusId() {
      return focusId;
    },
    get originKm() {
      return originKm;
    },
    direct,
    /** True while a guided tour has the camera. */
    get directed() {
      return director !== null;
    },
    focus,
    overview,
    update,
    applyScaleStep,
    distanceKm,
    isFlying: () => flight !== null,
    /** True while in (or gliding into) the first-person view. */
    get firstPerson() {
      return fp !== null && fp.target === 1;
    },
    setFirstPerson,
    setLook,
    setUp,
  };
}
