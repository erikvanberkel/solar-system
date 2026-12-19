// The camera beside something standing on a planet's ground: its up along the
// local vertical, turning with the planet so the landscape keeps still, and
// never under the ground. Near the planet only: far out it is today's camera.
import { smoothstep } from '../scale.js';

/** How much of the surface camera applies at a distance from its focus: 1 within 2 planet radii, 0 beyond 6. */
export function surfaceWeight(distanceKm, planetRadiusKm) {
  const d = Math.log(Math.max(distanceKm, 1e-9));
  return 1 - smoothstep(Math.log(2 * planetRadiusKm), Math.log(6 * planetRadiusKm), d);
}

/**
 * The camera's place, raised if it is under the ground. `offsetKm` is the camera
 * from the focus; `upDir` the local vertical, a unit vector;
 * `groundAboveKm(offsetKm)` the height of the ground at the camera's spot above
 * the focus, along `upDir`. The camera is left at least `clearanceKm` over it.
 */
export function liftAboveGround(offsetKm, upDir, groundAboveKm, clearanceKm = 0.004) {
  const height = offsetKm[0] * upDir[0] + offsetKm[1] * upDir[1] + offsetKm[2] * upDir[2];
  const lift = groundAboveKm(offsetKm) + clearanceKm - height;
  if (lift <= 0) return offsetKm;
  return [offsetKm[0] + lift * upDir[0], offsetKm[1] + lift * upDir[1], offsetKm[2] + lift * upDir[2]];
}

const EASE_SECONDS = 1; // gliding into the surface camera on arrival

/**
 * The surface camera for the object `id` while it is in focus. Each frame,
 * `update({ dt, upDir, spin, planetRadiusKm, groundAboveKm, kmPerUnit })` takes
 * the local vertical there (scene frame), the planet's turn since the last frame
 * (a quaternion) and the ground (see liftAboveGround). `release()` gives the
 * camera back as it was: scene +Y up, no turning.
 */
export function createSurfaceCamera({ camera, controller, id }) {
  const up = camera.up.clone();
  const turn = camera.quaternion.clone();
  const still = camera.quaternion.clone().identity();
  let ease = 0;

  function release() {
    if (ease === 0) return;
    ease = 0;
    controller.setUp([0, 1, 0]);
  }

  function update({ dt, upDir, spin, planetRadiusKm, groundAboveKm, kmPerUnit }) {
    if (controller.focusId !== id || controller.isFlying()) {
      release();
      return;
    }
    ease = Math.min(1, ease + dt / EASE_SECONDS);
    const distanceKm = camera.position.length() * kmPerUnit;
    const w = ease * surfaceWeight(distanceKm, planetRadiusKm);

    // Up: from scene +Y toward the local vertical.
    up.set(0, 1, 0).lerp(camera.position.clone().fromArray(upDir), w).normalize();
    controller.setUp(up.toArray());
    if (controller.firstPerson) return;

    // Turning with the planet, then clear of the ground.
    camera.position.applyQuaternion(turn.copy(still).slerp(spin, w));
    if (w > 0) {
      const p = camera.position;
      const lifted = liftAboveGround([p.x * kmPerUnit, p.y * kmPerUnit, p.z * kmPerUnit], upDir, groundAboveKm);
      p.set(lifted[0] / kmPerUnit, lifted[1] / kmPerUnit, lifted[2] / kmPerUnit);
    }
    camera.lookAt(0, 0, 0);
  }

  return { update, release };
}
