import * as THREE from 'three';
import { BODY_BY_ID } from '../data/bodies.js';
import {
  AROUND_SUN_IDS, orbitalElements, positionOnOrbit, solveKepler, orbitAnomalies, moonGeocentric,
} from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { MOONS, MOON_IDS, moonOffsetKm, periodDays } from '../astro/moons.js';
import { mapHeliocentric, moonMapper, moonOffsetFactor } from '../scale.js';
import { orbitOpacityFactor } from './orbitFade.js';
import { createSmoothLine } from './smoothLine.js';
import { moonShows } from './inSystem.js';
import { KM_PER_UNIT } from './units.js';

const N = 1024;
const MOON_N = 256;
const MOON_PERIOD_DAYS = 27.321661;
const OPACITY = 0.45;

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

  /** A moon's orbit round its shown planet, drawn as the moon itself is (see moonMapper). */
  function writeMoonOrbit(entry, id, planet, jd, t, o) {
    const shownKm = moonMapper(planet, world.trueHeliocentricKm(planet), t);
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
        focusHelioDistanceKm: Math.hypot(f0[0], f0[1], f0[2]),
      };
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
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
        if (!shown(id)) continue;
        const entry = lines.get(id);
        const el = orbitalElements(id, jd);
        const Es = orbitAnomalies(solveKepler(el.M, el.e), N);
        for (let k = 0; k <= N; k++) write(entry, k, eclToScene(mapHeliocentric(positionOnOrbit(el, Es[k]), t)), o);
        entry.line.commit(entry.count);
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
        if (shown(id)) writeMoonOrbit(lines.get(id), id, MOONS[id].planet, jd, t, o);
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
        writeMoonOrbit(spare, id, BODY_BY_ID[id].parent, jd, t, o);
        spare.line.setOpacity(OPACITY * k);
      });
    },
  };
}
