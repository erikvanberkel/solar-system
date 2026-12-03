import * as THREE from 'three';
import { BODIES, BODY_BY_ID } from '../data/bodies.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { bodyOrientation, moonOrientation, sceneBasis, IAU } from '../astro/rotation.js';
import { eclToScene } from '../astro/frames.js';
import { mapHeliocentric, mapMoon, moonOffsetFactor, sunRadiusKm, systemExtentKm, SUN_RADIUS_KM } from '../scale.js';
import { MOONS, MOON_IDS, moonOffsetKm, lockedOrientation } from '../astro/moons.js';
import { arrivalFromSun } from '../camera/flight.js';
import { createPlanetView } from './planet.js';
import { createPlanetMoonView } from './planetMoon.js';
import { createSunView } from './sun.js';
import { createEarthView } from './earth.js';
import { createEnceladusView } from './enceladus.js';
import { createIoView } from './io.js';
import { createTritonView } from './triton.js';
import { bodyDirection } from '../astro/plume.js';
import { KM_PER_UNIT } from './units.js';

export { KM_PER_UNIT };

// Sine of the Sun's height below which a place on the ground is too dim to arrive over.
const LOW_SUN = 0.25;

const VIEW_FACTORIES = { sun: createSunView, earth: createEarthView, io: createIoView, enceladus: createEnceladusView, triton: createTritonView };

/** Any other moon of a planet: dark in the planet's shadow, faintly lit by it at night. */
const createMoonView = (body, store) =>
  createPlanetMoonView(body, store, { shine: { color: BODY_BY_ID[body.parent].color, strength: 0.05 } });

const viewFactory = (id) => VIEW_FACTORIES[id] ?? (MOONS[id] ? createMoonView : createPlanetView);

/** Pole and prime meridian at jd: the IAU's, or for a moon it has none for, facing its planet. */
const orientation = (id, jd) => (IAU[id] ? bodyOrientation(id, jd) : lockedOrientation(id, jd));

/**
 * All bodies, positioned from the ephemeris through the scale mapping, with a
 * floating origin: the focus point sits at the scene origin every frame.
 */
export function createWorld(scene, store, { makeView } = {}) {
  const views = new Map();
  for (const body of BODIES) {
    const view = makeView?.(body, store) ?? viewFactory(body.id)(body, store);
    views.set(body.id, view);
    scene.add(view.group);
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.02));

  const posKm = new Map();
  const bases = new Map();
  const objects = new Map(); // things that are not bodies: spacecraft
  const smallPlaces = new Map(); // small moons asked about since the last compute: { offsetKm, shownKm, trueKm }
  let helio = null;
  let jdNow = 0;

  /** A small moon's place, worked out when first asked for and kept until the next compute. */
  function smallPlace(id) {
    let place = smallPlaces.get(id);
    if (!place) {
      place = { offsetKm: moonOffsetKm(id, jdNow), shownKm: null, trueKm: null };
      smallPlaces.set(id, place);
    }
    return place;
  }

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
      smallPlaces.clear();
      for (const body of BODIES) {
        if (body.id === 'moon') continue;
        bases.set(body.id, sceneBasis(orientation(body.id, jd)));
        if (!MOONS[body.id]) posKm.set(body.id, eclToScene(mapHeliocentric(helio[body.id], t)));
      }
      // Their planets keep their true size in both scales, and so do these orbits,
      // but for Saturn's system, which has a scale of its own (see mapMoon).
      for (const id of MOON_IDS) {
        const { planet } = MOONS[id];
        posKm.set(id, eclToScene(mapMoon(planet, helio[planet], moonOffsetKm(id, jd), t)));
      }
      const geo = [0, 1, 2].map((i) => helio.moon[i] - helio.earth[i]);
      const earth = mapHeliocentric(helio.earth, t);
      const f = moonOffsetFactor(t);
      posKm.set('moon', eclToScene([earth[0] + geo[0] * f, earth[1] + geo[1] * f, earth[2] + geo[2] * f]));
      bases.set('moon', sceneBasis(moonOrientation(geo)));
      for (const [id, object] of objects) posKm.set(id, object.compute(jd, t, helio));
    },

    /**
     * Adds something that is not a body, such as a spacecraft, so it can be
     * focused, flown to and labelled like one. `object` is
     * { id, view, radiusKm, frameDistanceKm, compute(jd, t, planets) → scene-frame km,
     *   trueHeliocentricKm() }; its view orients itself in view.update.
     */
    addObject(object) {
      objects.set(object.id, object);
      views.set(object.id, object.view);
      scene.add(object.view.group);
      posKm.set(object.id, object.compute(jdNow, world.t, helio));
    },

    /** Mapped position in the scene frame, km; a small moon's as its planet's other moons are shown (see mapMoon). */
    positionKm(id) {
      if (!BODY_BY_ID[id]?.small) return posKm.get(id);
      const place = smallPlace(id);
      const { parent } = BODY_BY_ID[id];
      place.shownKm ??= eclToScene(mapMoon(parent, helio[parent], place.offsetKm, world.t));
      return place.shownKm;
    },

    /** Where a flight to a body should view it from, if it has its own preference. */
    arrivalDir(id, towardSun) {
      const view = BODY_BY_ID[id]?.arrival;
      if (!view) return null;
      const { x, y, z } = bases.get(id);
      if (!view.over) return arrivalFromSun(towardSun, y, view);
      // Straight over a place on the ground, unless it is dark there.
      const d = bodyDirection(view.over.lat, view.over.lonE);
      const dir = [0, 1, 2].map((k) => d[0] * x[k] + d[1] * y[k] + d[2] * z[k]);
      const sunHeight = dir[0] * towardSun[0] + dir[1] * towardSun[1] + dir[2] * towardSun[2];
      return sunHeight > LOW_SUN ? dir : null;
    },

    /** Unmapped heliocentric position, ecliptic J2000 km (for real distances). */
    trueHeliocentricKm(id) {
      if (!BODY_BY_ID[id]?.small) return objects.get(id)?.trueHeliocentricKm() ?? helio[id];
      const place = smallPlace(id);
      const planet = helio[BODY_BY_ID[id].parent];
      place.trueKm ??= [0, 1, 2].map((k) => planet[k] + place.offsetKm[k]);
      return place.trueKm;
    },

    radiusKm(id) {
      if (objects.has(id)) return objects.get(id).radiusKm;
      return id === 'sun' ? sunRadiusKm(world.t) : BODY_BY_ID[id].equatorialRadiusKm;
    },

    frameDistanceKm(id) {
      if (objects.has(id)) return objects.get(id).frameDistanceKm;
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
        if (!b) continue; // not a body: orients itself
        m4.makeBasis(vx.fromArray(b.x), vy.fromArray(b.y), vz.fromArray(b.z));
        view.spin.quaternion.setFromRotationMatrix(m4);
        if (id === 'sun') view.group.scale.setScalar(sunScale);
      }
      sunPosUnits.copy(views.get('sun').group.position);
      camera.updateMatrixWorld();
      for (const view of views.values()) view.group.updateMatrixWorld(true);
      const frame = { jd: jdNow, timeS, sunPosUnits, camera, t: world.t };
      for (const view of views.values()) view.update(frame);
    },
  };
  return world;
}
