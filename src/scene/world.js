import * as THREE from 'three';
import { BODIES, BODY_BY_ID, planetOf } from '../data/bodies.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { bodyOrientation, bodyToScene, moonOrientation, sceneBasis, IAU } from '../astro/rotation.js';
import { eclToScene } from '../astro/frames.js';
import { mapHeliocentric, moonMapper, mapMoonHeliocentric, sunRadiusKm, systemExtentKm, SUN_RADIUS_KM } from '../scale.js';
import { MOONS, MOON_IDS, moonOffsetKm, lockedOrientation } from '../astro/moons.js';
import { arrivalFromSun } from '../camera/flight.js';
import { createPlanetView } from './planet.js';
import { createPlanetMoonView } from './planetMoon.js';
import { placeEclipses } from './eclipse.js';
import { GLOBES, sunlightPast } from '../astro/eclipse.js';
import { createSunView } from './sun.js';
import { createEarthView } from './earth.js';
import { createMarsView } from './mars.js';
import { createEnceladusView } from './enceladus.js';
import { createIoView } from './io.js';
import { createTritonView } from './triton.js';
import { bodyDirection } from '../astro/plume.js';
import { dot, sub } from '../astro/vec3.js';
import { KM_PER_UNIT } from './units.js';

// Sine of the Sun's height below which a place on the ground is too dim to arrive over.
const LOW_SUN = 0.25;
const ZERO = [0, 0, 0];

const VIEW_FACTORIES = {
  sun: createSunView, earth: createEarthView, mars: createMarsView, io: createIoView, enceladus: createEnceladusView, triton: createTritonView,
};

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
export function createWorld(scene, store) {
  const views = new Map();
  for (const body of BODIES) {
    const view = viewFactory(body.id)(body, store);
    views.set(body.id, view);
    scene.add(view.group);
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.02));

  const posKm = new Map();
  const bases = new Map();
  const objects = new Map(); // things that are not bodies: spacecraft
  const smallPlaces = new Map(); // small moons asked about since the last compute: { offsetKm, shownKm, trueKm }
  const offsetsKm = new Map(); // each moon from its planet, true km, ecliptic
  const mappers = new Map(); // per planet, how its moons are shown (see moonMapper), until the next compute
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

  function mapperFor(planet) {
    let mapper = mappers.get(planet);
    if (!mapper) {
      mapper = moonMapper(planet, helio[planet], world.t);
      mappers.set(planet, mapper);
    }
    return mapper;
  }

  const m4 = new THREE.Matrix4();
  const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
  const sunPosUnits = new THREE.Vector3();

  /**
   * Tells each body where the bodies that can shadow it are. Shadows are worked
   * out from where everything truly is, in either scale: in the viewable scale
   * the Moon is drawn ten times closer to Earth, and its shadow would otherwise
   * cross Earth every month.
   */
  function placeShadows() {
    for (const [id, view] of views) {
      if (!view.eclipse) continue;
      placeEclipses(view.eclipse, view.casters, {
        fromSun: helio[planetOf(BODY_BY_ID[id]) ?? id],
        // A moon from its planet, or the planet from its moon.
        offsetOf: (caster) => (caster.isMoon ? offsetsKm.get(caster.id) : offsetsKm.get(id).map((x) => -x)),
        poleOf: (caster) => bases.get(caster.id).y,
      });
    }
  }

  const globes = GLOBES.map((g) => ({ ...g, toKm: [0, 0, 0], pole: [0, 1, 0] }));

  /** Dims each spacecraft by the planets and moons that stand between it and the Sun, where they truly are. */
  function shadeObjects() {
    for (const object of objects.values()) {
      const light = object.view.modelLight;
      if (!light || object.lightsItself) continue;
      const at = object.trueHeliocentricKm();
      for (const g of globes) {
        // A moon is placed from its planet.
        const from = g.isMoon ? sub(helio[BODY_BY_ID[g.id].parent], at) : sub(helio[g.id], at);
        const off = g.isMoon ? offsetsKm.get(g.id) : ZERO;
        g.toKm = eclToScene([from[0] + off[0], from[1] + off[1], from[2] + off[2]]);
        g.pole = bases.get(g.id).y;
      }
      light.modelSunlight.value.fromArray(sunlightPast(eclToScene([-at[0], -at[1], -at[2]]), globes));
    }
  }

  const world = {
    views,
    t: 0,

    compute(jd, t) {
      jdNow = jd;
      world.t = t;
      helio = heliocentricPositions(jd);
      smallPlaces.clear();
      mappers.clear();
      for (const body of BODIES) {
        if (body.id === 'moon') continue;
        bases.set(body.id, sceneBasis(orientation(body.id, jd)));
        if (!MOONS[body.id]) posKm.set(body.id, eclToScene(mapHeliocentric(helio[body.id], t)));
      }
      // Their planets keep their true size in both scales, and so do these orbits,
      // but for the systems with a scale of their own (see moonMapper).
      for (const id of MOON_IDS) {
        const offset = moonOffsetKm(id, jd);
        offsetsKm.set(id, offset);
        posKm.set(id, eclToScene(mapperFor(MOONS[id].planet)(offset)));
      }
      const moonFromEarth = sub(helio.moon, helio.earth);
      offsetsKm.set('moon', moonFromEarth);
      posKm.set('moon', eclToScene(mapMoonHeliocentric(helio.earth, helio.moon, t)));
      bases.set('moon', sceneBasis(moonOrientation(moonFromEarth)));
      for (const [id, object] of objects) posKm.set(id, object.compute(jd, t, helio));
    },

    /**
     * Adds something that is not a body, such as a spacecraft, so it can be
     * focused, flown to and labelled like one. `object` is
     * { id, view, radiusKm, frameDistanceKm, compute(jd, t, planets) → scene-frame km,
     *   trueHeliocentricKm() }; its view orients itself in view.update. A view
     * with a `modelLight` (see createModelLight) is dimmed behind planets and moons,
     * unless the object says it `lightsItself`. It may
     * give arrivalDir(towardSun), where a flight to it should view it from, and
     * standsOn(), the body it stands on, if any.
     */
    addObject(object) {
      objects.set(object.id, object);
      views.set(object.id, object.view);
      scene.add(object.view.group);
      posKm.set(object.id, object.compute(jdNow, world.t, helio));
    },

    /** Takes such a thing away again. */
    removeObject(id) {
      views.get(id).group.removeFromParent();
      for (const kept of [objects, views, posKm]) kept.delete(id);
    },

    /** How a planet's moons are shown now: a moon's offset from it (km) to heliocentric ecliptic km (see moonMapper). */
    moonMapper: mapperFor,

    /** Mapped position in the scene frame, km; a small moon's as its planet's other moons are shown (see moonMapper). */
    positionKm(id) {
      if (!BODY_BY_ID[id]?.small) return posKm.get(id);
      const place = smallPlace(id);
      place.shownKm ??= eclToScene(mapperFor(BODY_BY_ID[id].parent)(place.offsetKm));
      return place.shownKm;
    },

    /** The body an object stands on (a rover on Mars), or null. */
    standsOn(id) {
      return objects.get(id)?.standsOn?.() ?? null;
    },

    /** Where a flight to a body should view it from, if it has its own preference. */
    arrivalDir(id, towardSun) {
      if (objects.has(id)) return objects.get(id).arrivalDir?.(towardSun) ?? null;
      const view = BODY_BY_ID[id]?.arrival;
      if (!view) return null;
      const basis = bases.get(id);
      if (!view.over) return arrivalFromSun(towardSun, basis.y, view);
      // Straight over a place on the ground, unless it is dark there.
      const dir = bodyToScene(bodyDirection(view.over.lat, view.over.lonE), basis);
      return dot(dir, towardSun) > LOW_SUN ? dir : null;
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
      placeShadows();
      shadeObjects();
      sunPosUnits.copy(views.get('sun').group.position);
      camera.updateMatrixWorld();
      for (const view of views.values()) view.group.updateMatrixWorld(true);
      const frame = { jd: jdNow, timeS, sunPosUnits, camera, t: world.t };
      for (const view of views.values()) view.update(frame);
    },
  };
  return world;
}
