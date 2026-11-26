import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createFlight, advanceFlight, sampleFlight, arrivalDirection, pushOutside } from './flight.js';
import { isClick, shouldFocusOnClick } from './input.js';
import { cameraDistanceAfterScaleStep, remapHeliocentric } from '../scale.js';
import { KM_PER_UNIT } from '../scene/units.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const OVERVIEW_ELEVATION = (35 * Math.PI) / 180;

/**
 * Orbit camera around the focused body (always at the scene origin thanks to
 * the floating origin), smooth flights between bodies, overview framing,
 * click-to-focus picking and scale-switch distance handling.
 */
export function createCameraController({ camera, domElement, world, onFocusChange, onArrive }) {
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

  const distanceKm = () => camera.position.length() * KM_PER_UNIT;
  const currentDir = () => camera.position.clone().normalize().toArray();

  function setLimits() {
    controls.minDistance = (1.05 * world.radiusKm(focusId)) / KM_PER_UNIT;
    controls.maxDistance = (3 * world.extentKm()) / KM_PER_UNIT;
  }

  function placeCamera(dir, dKm) {
    camera.position.set(dir[0], dir[1], dir[2]).multiplyScalar(dKm / KM_PER_UNIT);
    camera.up.set(0, 1, 0);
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
    return arrivalDirection([toSun[0] / l, toSun[1] / l, toSun[2] / l]);
  }

  function focus(id, { instant = false, distanceKm: toDistance, dir, framesSystem = false } = {}) {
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
    if (flight) {
      advanceFlight(flight, dt);
      const s = sampleFlight(flight, world.positionKm(flightTargetId));
      originKm = s.originKm;
      // Bend around bodies: keep the camera at least 1.1 radii from every body.
      const cam = [0, 1, 2].map((i) => originKm[i] + s.dir[i] * s.distanceKm);
      const spheres = [...world.views.keys()].map((id) => ({ centerKm: world.positionKm(id), radiusKm: world.radiusKm(id) }));
      const p = pushOutside(cam, spheres, 1.1);
      camera.position.set(
        (p[0] - originKm[0]) / KM_PER_UNIT,
        (p[1] - originKm[1]) / KM_PER_UNIT,
        (p[2] - originKm[2]) / KM_PER_UNIT,
      );
      camera.up.set(0, 1, 0);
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
  function pick(clientX, clientY) {
    const rect = domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const objects = [...world.views.values()].flatMap((v) => v.pickables);
    const hit = raycaster.intersectObjects(objects, false)[0];
    return hit ? hit.object.userData.bodyId : null;
  }

  let down = null;
  domElement.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const click = isClick(down, { x: e.clientX, y: e.clientY });
    down = null;
    if (!click) return;
    const id = pick(e.clientX, e.clientY);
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
    controls,
    focus,
    overview,
    update,
    applyScaleStep,
    distanceKm,
    isFlying: () => flight !== null,
    pick,
  };
}
