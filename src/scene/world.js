import * as THREE from 'three';
import { BODIES, BODY_BY_ID } from '../data/bodies.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { bodyOrientation, moonOrientation, sceneBasis } from '../astro/rotation.js';
import { eclToScene } from '../astro/frames.js';
import { mapHeliocentric, moonOffsetFactor, sunRadiusKm, systemExtentKm, SUN_RADIUS_KM } from '../scale.js';
import { createPlanetView } from './planet.js';
import { KM_PER_UNIT } from './units.js';

export { KM_PER_UNIT };

/** Temporary emissive Sun (replaced by the shader Sun in sun.js). */
function createBasicSunView(body, store) {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const material = new THREE.MeshBasicMaterial({ map: store.get(body.textures.map.lo), color: new THREE.Color(2.5, 2.5, 2.5) });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(body.radiusKm / KM_PER_UNIT, 96, 48), material);
  mesh.userData.bodyId = body.id;
  spin.add(mesh);
  const light = new THREE.PointLight(0xffffff, 4, 0, 0);
  group.add(light);
  return { id: body.id, body, group, spin, mesh, light, pickables: [mesh], async setTextureSet() {}, update() {} };
}

/**
 * All bodies, positioned from the ephemeris through the scale mapping, with a
 * floating origin: the focus point sits at the scene origin every frame.
 */
export function createWorld(scene, store, { makeView } = {}) {
  const views = new Map();
  for (const body of BODIES) {
    const view =
      makeView?.(body, store) ?? (body.id === 'sun' ? createBasicSunView(body, store) : createPlanetView(body, store));
    views.set(body.id, view);
    scene.add(view.group);
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.02));

  const posKm = new Map();
  const bases = new Map();
  let helio = null;
  let jdNow = 0;
  const m4 = new THREE.Matrix4();
  const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
  const sunPosUnits = new THREE.Vector3();

  const world = {
    views,
    t: 0,

    compute(jd, t) {
      jdNow = jd;
      world.t = t;
      helio = heliocentricPositions(jd);
      for (const body of BODIES) {
        if (body.id === 'moon') continue;
        posKm.set(body.id, eclToScene(mapHeliocentric(helio[body.id], t)));
        bases.set(body.id, sceneBasis(bodyOrientation(body.id, jd)));
      }
      const geo = [0, 1, 2].map((i) => helio.moon[i] - helio.earth[i]);
      const earth = mapHeliocentric(helio.earth, t);
      const f = moonOffsetFactor(t);
      posKm.set('moon', eclToScene([earth[0] + geo[0] * f, earth[1] + geo[1] * f, earth[2] + geo[2] * f]));
      bases.set('moon', sceneBasis(moonOrientation(geo)));
    },

    /** Mapped position in the scene frame, km. */
    positionKm(id) {
      return posKm.get(id);
    },

    /** Unmapped heliocentric position, ecliptic J2000 km (for real distances). */
    trueHeliocentricKm(id) {
      return helio[id];
    },

    radiusKm(id) {
      return id === 'sun' ? sunRadiusKm(world.t) : BODY_BY_ID[id].equatorialRadiusKm;
    },

    frameDistanceKm(id) {
      if (id === 'sun') return 3.5 * sunRadiusKm(world.t);
      const b = BODY_BY_ID[id];
      return b.frameFactor * b.frameRadiusKm;
    },

    extentKm() {
      return systemExtentKm(world.t);
    },

    place(originKm, camera, timeS) {
      const sunScale = sunRadiusKm(world.t) / SUN_RADIUS_KM;
      for (const [id, view] of views) {
        const p = posKm.get(id);
        view.group.position.set(
          (p[0] - originKm[0]) / KM_PER_UNIT,
          (p[1] - originKm[1]) / KM_PER_UNIT,
          (p[2] - originKm[2]) / KM_PER_UNIT,
        );
        const b = bases.get(id);
        m4.makeBasis(vx.fromArray(b.x), vy.fromArray(b.y), vz.fromArray(b.z));
        view.spin.quaternion.setFromRotationMatrix(m4);
        if (id === 'sun') view.group.scale.setScalar(sunScale);
      }
      sunPosUnits.copy(views.get('sun').group.position);
      const frame = { jd: jdNow, timeS, sunPosUnits, camera, t: world.t };
      for (const view of views.values()) view.update(frame);
    },
  };
  return world;
}
