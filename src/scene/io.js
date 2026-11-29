import * as THREE from 'three';
import { createPlanetMoonView } from './planetMoon.js';
import { createPlumes } from './plumes.js';
import { addShaderPatch } from './atmosphere.js';
import { VOLCANOES, volcanoDirection, plumeGrains, GM_KM3_S2 } from '../astro/io.js';

const JUPITERSHINE = { color: '#f2dcc0', strength: 0.06 };

// Umbrellas of dust and gas that keep their brightness to the top of their arc.
const PLUMES = {
  gm: GM_KM3_S2, radiusKm: 1818, color: '#b9c8ff', brightness: 0.12,
  widthKm: 6, spread: 0.035, thinning: 0.4, fadeHeightKm: 700,
  flightRate: 110,
};

// How strongly the lava glows by night, and the share of that left in daylight.
const GLOW = 2.4;
const GLOW_BY_DAY = 0.04;

/**
 * Hot lava at each volcano, shining by its own heat: strongest where the map is
 * dark, which is where the fresh lava lies. Brighter than the eye would see it.
 */
function addLava(view) {
  const spots = VOLCANOES.map((v) => new THREE.Vector4(...volcanoDirection(v), v.glowKm / view.body.radiusKm));
  const uniforms = { lavaSpots: { value: spots }, lavaSunLocal: { value: new THREE.Vector3(1, 0, 0) } };
  addShaderPatch(view.material, 'lava', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBodyDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyDir = normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 lavaSpots[${spots.length}];
        uniform vec3 lavaSunLocal;
        varying vec3 vBodyDir;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 here = normalize(vBodyDir);
          float dark = 1.0 - smoothstep(0.03, 0.25, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
          float heat = 0.0;
          for (int i = 0; i < ${spots.length}; i++) {
            float d = distance(here, lavaSpots[i].xyz) / lavaSpots[i].w;
            // A bright vent, and the dark ground around it glowing less.
            heat += exp(-d * d * 14.0) + dark * exp(-d * d * 1.5) * 0.8;
          }
          float day = smoothstep(-0.1, 0.2, dot(here, lavaSunLocal)) * sunlight;
          totalEmissiveRadiance += mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.55, 0.2), clamp(heat - 0.5, 0.0, 1.0))
            * min(heat, 1.5) * ${GLOW.toFixed(2)} * mix(1.0, ${GLOW_BY_DAY.toFixed(3)}, day);
        }`,
      );
  });
  const sunLocal = new THREE.Vector3();
  view.extras.push((frame, { sunWorld }) => {
    uniforms.lavaSunLocal.value.copy(view.spin.worldToLocal(sunLocal.copy(sunWorld))).normalize();
  });
}

/** Io: sulphur plains, glowing lava and volcanic plumes. */
export function createIoView(body, store) {
  const view = createPlanetMoonView(body, store, {
    shine: JUPITERSHINE,
    activity: createPlumes(plumeGrains(), PLUMES),
  });
  addLava(view);
  return view;
}
