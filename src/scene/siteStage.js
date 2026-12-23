import * as THREE from 'three';
import { KM_PER_UNIT, METRE } from './units.js';
import { createLaunchGround } from './launchGround.js';
import { AIR_KM, createLaunchSky } from './launchSky.js';
import { createSmoke } from './launchSmoke.js';
import { allOrNone } from '../allOrNone.js';
import { eclToScene } from '../astro/frames.js';
import { add } from '../astro/vec3.js';
import { RE_KM, mapHeliocentric } from '../scale.js';

const EARTH_RADIUS = RE_KM / KM_PER_UNIT;
const SKYLIGHT = new THREE.Color(0.62, 0.8, 1.05);

/**
 * A place on Earth seen from close by, for a guided tour: the ground round `site`
 * (see createSite) and the sky over it, as an object for the world (see
 * createWorld's addObject) with its axes east, up and south there. `metres` is
 * the group to put things in, in metres. On a device short of memory the pictures
 * of the ground are at most `smallPx` across. What stands or flies there is given to `play`,
 * and `light` (see createModelLight) is what its materials are lit by:
 * `startJd` is when its seconds count from, `pose(s)` puts it where it is then,
 * `root` and `radius` (m) are what casts a shadow, `materials` what the sky
 * lights, and `writeSmoke(put, s)` its smoke, of `puffs` puffs (see createSmoke),
 * which lies on the ground until `offGround` seconds.
 * `release()` frees it all: the pictures of the ground alone take over a hundred megabytes.
 */
export async function createSiteStage({ id, name, scene, store, site, smallPx, light = null, puffs = 0 }) {
  const pictures = await allOrNone(Object.entries(site.ground).map(async ([which, { path, size }]) => (
    { which, map: await store.siteGround.load(path, { size, smallPx }), release: () => store.siteGround.release(path) }
  )));
  const textures = Object.fromEntries(pictures.map(({ which, map }) => [which, map]));

  const group = new THREE.Group();
  group.name = id;
  group.visible = false;
  const metres = new THREE.Group();
  metres.scale.setScalar(METRE);
  group.add(metres);
  const ground = createLaunchGround(site, textures);
  ground.mesh.scale.setScalar(1000);
  metres.add(ground.mesh);
  const smoke = puffs > 0 ? createSmoke(puffs) : null;
  if (smoke) metres.add(smoke.mesh);
  const sky = createLaunchSky();
  sky.mesh.visible = false;
  scene.add(sky.mesh);

  const basis = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const toSun = new THREE.Vector3(), eye = new THREE.Vector3(), up = new THREE.Vector3();
  let act = null; // what is given to play
  let seconds = 0;
  let withSky = false;
  let trueKm = [0, 0, 0];
  /** Where the site is in the world, given its `frame` at the time (see createSite). */
  const placeKm = (frame, t, planets) => add(eclToScene(mapHeliocentric(planets.earth, t)), frame.offsetKm);

  const view = {
    id,
    body: { name, color: '#ffffff' },
    group,
    hidden: true,
    pickables: [],
    modelLight: light,
    shadowCaster: null,
    update({ sunPosUnits, camera }) {
      sky.mesh.visible = withSky;
      if (!group.visible) return;
      toSun.copy(sunPosUnits).sub(group.position).normalize();
      eye.copy(camera.position).sub(group.position); // scene units from the site
      up.copy(eye).addScaledVector(Y, EARTH_RADIUS); // from Earth's centre
      const heightKm = (up.length() - EARTH_RADIUS) * KM_PER_UNIT;
      up.normalize();
      sky.update({ cameraPosition: camera.position, up, toSun, heightKm, sunHeight: toSun.dot(up) });
      ground.update({ heightKm, toSun, sunHeight: toSun.dot(Y) });
      if (!act) return;
      eye.applyMatrix4(basis.clone().transpose()).divideScalar(METRE);
      smoke?.update({ write: (put) => act.writeSmoke(put, seconds), eye, camera, toSun, overGround: seconds < act.offGround });
      // Light from the sky by day, and from the flames below.
      const air = Math.exp(-heightKm / AIR_KM);
      for (const m of act.materials) m.emissive.copy(m.userData.own).multiply(SKYLIGHT).multiplyScalar(0.05 + 0.3 * air);
    },
  };

  return {
    metres,
    placeKm,
    /** For the world. */
    object: {
      id,
      view,
      radiusKm: 0.03,
      frameDistanceKm: 0.2,
      lightsItself: true,
      compute(jd, t, planets) {
        const frame = site.frame(jd);
        basis.makeBasis(X.fromArray(frame.x), Y.fromArray(frame.y), Z.fromArray(frame.z));
        group.quaternion.setFromRotationMatrix(basis);
        trueKm = planets.earth;
        if (act) {
          seconds = (jd - act.startJd) * 86400;
          if (group.visible) act.pose(seconds);
        }
        return placeKm(frame, t, planets);
      },
      trueHeliocentricKm: () => trueKm,
    },
    play(what) {
      act = what;
      for (const m of act.materials) m.userData.own = m.color.clone();
      view.shadowCaster = { root: act.root, centre: new THREE.Vector3(), radius: act.radius };
    },
    /** `high`: from so high up, and so far off, that the ground is the globe's own. */
    show(on, { high = false } = {}) {
      group.visible = on;
      withSky = on;
      ground.mesh.visible = !high;
      if (!withSky) sky.mesh.visible = false;
    },
    release() {
      sky.mesh.removeFromParent();
      for (const root of [group, sky.mesh]) {
        root.traverse((o) => {
          o.geometry?.dispose();
          for (const m of [o.material ?? []].flat()) m.dispose();
        });
      }
      smoke?.release();
      for (const picture of pictures) picture.release();
    },
  };
}
