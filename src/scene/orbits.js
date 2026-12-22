import * as THREE from 'three';
import { BODY_BY_ID } from '../data/bodies.js';
import {
  AROUND_SUN_IDS, orbitalElements, orbitFrame, solveKepler, orbitAnomalySteps, moonGeocentric,
} from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { MOONS, MOON_IDS, moonOffsetKm, periodDays } from '../astro/moons.js';
import { mapHeliocentricDistance, moonOffsetFactor } from '../scale.js';
import { orbitOpacityFactor } from './orbitFade.js';
import { createSmoothLine } from './smoothLine.js';
import { moonShows } from './inSystem.js';
import { KM_PER_UNIT } from './units.js';
import { dist, len } from '../astro/vec3.js';

const N = 1024;
const MOON_N = 256;
const MOON_PERIOD_DAYS = 27.321661;
const OPACITY = 0.45;
const stepCos = orbitAnomalySteps(N).map((x) => Math.cos(x)), stepSin = orbitAnomalySteps(N).map((x) => Math.sin(x));

/**
 * Orbit lines, rebuilt every frame relative to the floating origin. Each line
 * starts at the body's current position and is densest there, so it passes
 * through the body at any zoom level.
 */
export function createOrbits(scene, world) {
  const group = new THREE.Group();
  group.name = 'orbits';
  scene.add(group);
  const lines = new Map();

  function makeLine(id, count) {
    const line = createSmoothLine({ capacity: count, color: BODY_BY_ID[id].color, opacity: OPACITY });
    group.add(line.mesh);
    lines.set(id, { line, pos: line.positions, count });
  }
  for (const id of AROUND_SUN_IDS) makeLine(id, N + 1);
  makeLine('moon', MOON_N + 1);
  for (const id of MOON_IDS) makeLine(id, MOON_N + 1);

  // Two spare lines, lent to small moons (the one in focus and the one pointed at) and coloured as the moon.
  const spares = [0, 1].map(() => {
    const line = createSmoothLine({ capacity: MOON_N + 1, opacity: OPACITY });
    group.add(line.mesh);
    return { line, pos: line.positions, count: MOON_N + 1, id: null };
  });

  function write(entry, k, p, o) {
    entry.pos[3 * k] = (p[0] - o[0]) / KM_PER_UNIT;
    entry.pos[3 * k + 1] = (p[1] - o[1]) / KM_PER_UNIT;
    entry.pos[3 * k + 2] = (p[2] - o[2]) / KM_PER_UNIT;
  }

  /**
   * A body's orbit round the Sun, from where it is now once round: thousands of
   * points a frame, so each is turned on from the body's own anomaly (the sum
   * of two angles) and written straight in, in the scene's axes (see eclToScene).
   */
  function writeSunOrbit({ line, pos, count }, id, jd, t, o) {
    const el = orbitalElements(id, jd);
    const { a, b, e, x, y } = orbitFrame(el);
    const E0 = solveKepler(el.M, el.e);
    const c0 = Math.cos(E0), s0 = Math.sin(E0);
    for (let k = 0, i = 0; k <= N; k++) {
      const c = c0 * stepCos[k] - s0 * stepSin[k];
      const s = s0 * stepCos[k] + c0 * stepSin[k];
      const r = a * (1 - e * c); // from the Sun
      const f = mapHeliocentricDistance(r, t) / r;
      const xp = a * (c - e) * f, yp = b * s * f;
      pos[i++] = (x[0] * xp + y[0] * yp - o[0]) / KM_PER_UNIT;
      pos[i++] = (x[2] * xp + y[2] * yp - o[1]) / KM_PER_UNIT;
      pos[i++] = (-(x[1] * xp + y[1] * yp) - o[2]) / KM_PER_UNIT;
    }
    line.commit(count);
  }

  /** A moon's orbit round its shown planet, drawn as the moon itself is (see moonMapper). */
  function writeMoonOrbit(entry, id, planet, jd, o) {
    const shownKm = world.moonMapper(planet);
    const period = periodDays(id);
    for (let k = 0; k <= MOON_N; k++) write(entry, k, eclToScene(shownKm(moonOffsetKm(id, jd + (k * period) / MOON_N))), o);
    entry.line.commit(entry.count);
  }

  return {
    get visible() {
      return group.visible;
    },
    setVisible(v) {
      group.visible = v;
    },
    /** `extra`: up to two small moons whose orbits to draw as well, `[{ id, opacity }]`. */
    update({ jd, t, originKm, focusId, cameraDistanceKm, extra = [] }) {
      if (!group.visible) return;
      const o = originKm;

      // How strongly each line shows, worked out first so a hidden line costs no points.
      const f0 = world.positionKm(focusId);
      const fade = {
        focusId,
        cameraDistanceKm,
        focusRadiusKm: world.radiusKm(focusId),
        focusHelioDistanceKm: len(f0),
      };
      const factors = new Map();
      for (const id of lines.keys()) {
        const parent = BODY_BY_ID[id].parent;
        const focusInSystem = parent !== 'sun' && moonShows({
          moonId: id,
          focusId,
          focusToPlanetKm: dist(f0, world.positionKm(parent)),
          moonToPlanetKm: dist(world.positionKm(id), world.positionKm(parent)),
        });
        factors.set(id, orbitOpacityFactor({ id, focusInSystem, ...fade }));
      }
      const shown = (id) => factors.get(id) > 0.001;

      for (const id of AROUND_SUN_IDS) {
        if (shown(id)) writeSunOrbit(lines.get(id), id, jd, t, o);
      }

      if (shown('moon')) {
        const moon = lines.get('moon');
        const earth = world.positionKm('earth');
        const f = moonOffsetFactor(t);
        for (let k = 0; k <= MOON_N; k++) {
          const g = eclToScene(moonGeocentric(jd + (k * MOON_PERIOD_DAYS) / MOON_N));
          write(moon, k, [earth[0] + g[0] * f, earth[1] + g[1] * f, earth[2] + g[2] * f], o);
        }
        moon.line.commit(moon.count);
      }

      for (const id of MOON_IDS) {
        if (shown(id)) writeMoonOrbit(lines.get(id), id, MOONS[id].planet, jd, o);
      }

      for (const [id, entry] of lines) {
        const k = factors.get(id);
        entry.line.setOpacity(OPACITY * k);
        entry.line.mesh.visible = k > 0.001;
      }

      // The small moons' lines: whoever asked for them decided they show; they fade up close as any moon's own does.
      spares.forEach((spare, i) => {
        const id = extra[i]?.id;
        const k = id ? extra[i].opacity * orbitOpacityFactor({ id, focusInSystem: true, ...fade }) : 0;
        spare.line.mesh.visible = k > 0.001;
        if (!spare.line.mesh.visible) return;
        if (spare.id !== id) {
          spare.id = id;
          spare.line.mesh.material.uniforms.color.value.set(BODY_BY_ID[id].color);
        }
        writeMoonOrbit(spare, id, BODY_BY_ID[id].parent, jd, o);
        spare.line.setOpacity(OPACITY * k);
      });
    },
  };
}
