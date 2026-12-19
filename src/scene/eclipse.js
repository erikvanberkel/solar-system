import * as THREE from 'three';
import { addShaderPatch } from './atmosphere.js';
import { KM_PER_UNIT } from './units.js';
import { SUN_RADIUS_KM } from '../scale.js';
import { eclToScene } from '../astro/frames.js';

/**
 * The shadows other bodies cast on a material's surface: for every point, how
 * much of the Sun's disc each caster hides (as sunCover in src/astro/eclipse.js),
 * so a shadow has a dark middle and a soft edge of the right widths.
 * `casters` are the bodies that can shadow this one (SHADOW_CASTERS). Returns
 * the uniforms: `eclipseBody` (per caster: its centre from this body's centre
 * in scene units, and its radius), `eclipsePole` (its pole, and its
 * flattening), `eclipseSunDir` and `eclipseSunSize`, to be set every frame
 * (placeEclipses).
 */
export function addEclipses(material, casters, uniforms = createEclipseUniforms(casters)) {
  const n = casters.length;
  addShaderPatch(material, `eclipse${n}`, (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEclipsePos;')
      // From the body's centre, along the scene's axes.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEclipsePos = mat3(modelMatrix) * position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec4 eclipseBody[${n}];
        uniform vec4 eclipsePole[${n}];
        uniform vec3 eclipseLightRound[${n}];
        uniform vec3 eclipseSunDir;
        uniform float eclipseSunSize;
        varying vec3 vEclipsePos;
        vec3 eclipseLight() {
          vec3 light = vec3(1.0);
          for (int i = 0; i < ${n}; i++) {
            vec4 pole = eclipsePole[i];
            vec3 d = eclipseBody[i].xyz - vEclipsePos;
            d += pole.w * dot(d, pole.xyz) * pole.xyz;
            vec3 s = normalize(eclipseSunDir + pole.w * dot(eclipseSunDir, pole.xyz) * pole.xyz);
            if (dot(d, s) <= 0.0) continue;
            float dist = length(d);
            float size = eclipseBody[i].w / dist;
            float sep = length(cross(d, s)) / dist;
            float cover = min(1.0, (size * size) / (eclipseSunSize * eclipseSunSize))
              * (1.0 - smoothstep(abs(size - eclipseSunSize), size + eclipseSunSize, sep));
            light *= mix(vec3(1.0), eclipseLightRound[i], cover);
          }
          return light;
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 el = eclipseLight();
          reflectedLight.directDiffuse *= el;
          reflectedLight.directSpecular *= el;
        }`,
      );
  });
  return uniforms;
}

function createEclipseUniforms(casters) {
  return {
    eclipseBody: { value: casters.map(() => new THREE.Vector4(0, 0, 0, 0)) },
    eclipsePole: { value: casters.map(() => new THREE.Vector4(0, 1, 0, 0)) },
    eclipseLightRound: { value: casters.map((c) => new THREE.Vector3(...c.lightRound)) },
    eclipseSunDir: { value: new THREE.Vector3(1, 0, 0) },
    eclipseSunSize: { value: 0.0046 },
  };
}

/**
 * Sets a body's eclipse uniforms for this frame. `fromSun` is its planet from
 * the Sun and `offsetOf(caster)` a caster's centre from the body's, both
 * ecliptic km; `poleOf(caster)` the caster's pole, a unit vector along the
 * scene's axes.
 */
export function placeEclipses(uniforms, casters, { fromSun, offsetOf, poleOf }) {
  const sunKm = Math.hypot(fromSun[0], fromSun[1], fromSun[2]);
  uniforms.eclipseSunDir.value.fromArray(eclToScene(fromSun)).multiplyScalar(-1 / sunKm);
  uniforms.eclipseSunSize.value = SUN_RADIUS_KM / sunKm;
  const s = 1 / KM_PER_UNIT;
  casters.forEach((caster, i) => {
    const offset = eclToScene(offsetOf(caster));
    uniforms.eclipseBody.value[i].set(offset[0] * s, offset[1] * s, offset[2] * s, caster.radiusKm / KM_PER_UNIT);
    const pole = poleOf(caster);
    uniforms.eclipsePole.value[i].set(pole[0], pole[1], pole[2], caster.flattening);
  });
}
