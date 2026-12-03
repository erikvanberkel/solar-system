import * as THREE from 'three';
import { BODY_BY_ID } from '../data/bodies.js';
import {
  AROUND_SUN_IDS, orbitalElements, positionOnOrbit, solveKepler, orbitAnomalies, moonGeocentric,
} from '../astro/ephemeris.js';
import { eclToScene } from '../astro/frames.js';
import { MOONS, MOON_IDS, moonOffsetKm, periodDays } from '../astro/moons.js';
import { mapHeliocentric, mapMoon, moonOffsetFactor } from '../scale.js';
import { orbitOpacityFactor } from './orbitFade.js';
import { KM_PER_UNIT } from './units.js';

const N = 1024;
const MOON_N = 256;
const MOON_PERIOD_DAYS = 27.321661;
const IN_SYSTEM = 2; // the focus is in a moon's system within this many times the moon's distance from its planet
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
    const pos = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.LineBasicMaterial({
      color: BODY_BY_ID[id].color, transparent: true, opacity: OPACITY, depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    group.add(line);
    lines.set(id, { line, pos, material, geometry });
  }
  for (const id of AROUND_SUN_IDS) makeLine(id, N + 1);
  makeLine('moon', MOON_N + 1);
  for (const id of MOON_IDS) makeLine(id, MOON_N + 1);

  function write(entry, k, p, o) {
    entry.pos[3 * k] = (p[0] - o[0]) / KM_PER_UNIT;
    entry.pos[3 * k + 1] = (p[1] - o[1]) / KM_PER_UNIT;
    entry.pos[3 * k + 2] = (p[2] - o[2]) / KM_PER_UNIT;
  }

  return {
    get visible() {
      return group.visible;
    },
    setVisible(v) {
      group.visible = v;
    },
    update({ jd, t, originKm, focusId, cameraDistanceKm }) {
      if (!group.visible) return;
      const o = originKm;
      for (const id of AROUND_SUN_IDS) {
        const entry = lines.get(id);
        const el = orbitalElements(id, jd);
        const Es = orbitAnomalies(solveKepler(el.M, el.e), N);
        for (let k = 0; k <= N; k++) write(entry, k, eclToScene(mapHeliocentric(positionOnOrbit(el, Es[k]), t)), o);
        entry.geometry.attributes.position.needsUpdate = true;
      }

      const moon = lines.get('moon');
      const earth = world.positionKm('earth');
      const f = moonOffsetFactor(t);
      for (let k = 0; k <= MOON_N; k++) {
        const g = eclToScene(moonGeocentric(jd + (k * MOON_PERIOD_DAYS) / MOON_N));
        write(moon, k, [earth[0] + g[0] * f, earth[1] + g[1] * f, earth[2] + g[2] * f], o);
      }
      moon.geometry.attributes.position.needsUpdate = true;

      // Each moon's orbit round its shown planet, drawn as the moon itself is (see mapMoon).
      for (const id of MOON_IDS) {
        const entry = lines.get(id);
        const { planet } = MOONS[id];
        const planetKm = world.trueHeliocentricKm(planet);
        for (let k = 0; k <= MOON_N; k++) {
          const m = moonOffsetKm(id, jd + (k * periodDays(id)) / MOON_N);
          write(entry, k, eclToScene(mapMoon(planet, planetKm, m, t)), o);
        }
        entry.geometry.attributes.position.needsUpdate = true;
      }

      const f0 = world.positionKm(focusId);
      const fade = {
        focusId,
        cameraDistanceKm,
        focusRadiusKm: world.radiusKm(focusId),
        focusHelioDistanceKm: Math.hypot(f0[0], f0[1], f0[2]),
      };
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      for (const [id, entry] of lines) {
        const parent = BODY_BY_ID[id].parent;
        const focusInSystem = parent !== 'sun'
          && dist(f0, world.positionKm(parent)) < IN_SYSTEM * dist(world.positionKm(id), world.positionKm(parent));
        const k = orbitOpacityFactor({ id, focusInSystem, ...fade });
        entry.material.opacity = OPACITY * k;
        entry.line.visible = k > 0.001;
      }
    },
  };
}
