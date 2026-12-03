import * as THREE from 'three';
import { createPlanetView } from './planet.js';
import { addShaderPatch } from './atmosphere.js';
import { moonLight } from '../astro/moons.js';
import { eclToScene } from '../astro/frames.js';

/**
 * A moon of another planet: darkened when it passes through the planet's
 * shadow, its night side lit faintly by the planet, perhaps with something
 * rising from it. `shine` is { color, strength }, the planet's light as a share
 * of the albedo under a full planet. `activity`, if given, is the plumes or
 * geysers: { mesh, update }, as from createPlumes; `strength(jd)`, if given,
 * says how hard they are blowing.
 */
export function createPlanetMoonView(body, store, { shine, activity = null, strength = () => 1 }) {
  const material = new THREE.MeshStandardMaterial({ map: store.get(body.textures.map.lo), roughness: 1, metalness: 0 });
  const uniforms = {
    sunlight: { value: 1 },
    planetShine: { value: new THREE.Color(0, 0, 0) },
    planetDirView: { value: new THREE.Vector3(1, 0, 0) },
  };
  addShaderPatch(material, 'planetMoon', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float sunlight;\nuniform vec3 planetShine;\nuniform vec3 planetDirView;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * planetShine * max(dot(normalize(vNormal), planetDirView), 0.0);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunlight;
        reflectedLight.directSpecular *= sunlight;`,
      );
  });

  const view = createPlanetView(body, store, { material });
  if (activity) view.spin.add(activity.mesh);
  view.activity = activity;
  view.uniforms = uniforms;

  const colour = new THREE.Color(shine.color);
  const sunLocal = new THREE.Vector3();
  const camLocal = new THREE.Vector3();
  view.extras.push((frame, { sunWorld }) => {
    const light = moonLight(body.id, frame.jd);
    uniforms.sunlight.value = light.sunlight;
    uniforms.planetShine.value.copy(colour).multiplyScalar(shine.strength * light.planetPhase);
    uniforms.planetDirView.value.fromArray(eclToScene(light.toPlanet)).transformDirection(frame.camera.matrixWorldInverse);
    if (!activity) return;
    view.spin.worldToLocal(sunLocal.copy(sunWorld)).normalize();
    view.spin.worldToLocal(camLocal.copy(frame.camera.position));
    activity.update({ timeS: frame.timeS, sunLocal, camLocal, strength: strength(frame.jd), sunlight: light.sunlight });
  });
  return view;
}
