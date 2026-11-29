import * as THREE from 'three';
import { createPlanetView } from './planet.js';
import { createPlumes } from './plumes.js';
import { addShaderPatch } from './atmosphere.js';
import { enceladusLight, plumeActivity } from '../astro/enceladus.js';
import { eclToScene } from '../astro/frames.js';

// Light from Saturn on the night side, as a share of the albedo, under a full
// Saturn. Brighter than life, so the dark side can be made out.
const SATURNSHINE = 0.09;

/**
 * Enceladus: bright ice, darkened when it passes through Saturn's shadow, its
 * night side lit faintly by Saturn, and the jets at its south pole.
 */
export function createEnceladusView(body, store) {
  const material = new THREE.MeshStandardMaterial({ map: store.get(body.textures.map.lo), roughness: 1, metalness: 0 });
  const uniforms = {
    sunlight: { value: 1 },
    saturnShine: { value: 0 },
    saturnDirView: { value: new THREE.Vector3(1, 0, 0) },
  };
  addShaderPatch(material, 'enceladus', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float sunlight;\nuniform float saturnShine;\nuniform vec3 saturnDirView;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.9, 0.72) * saturnShine
          * max(dot(normalize(vNormal), saturnDirView), 0.0);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunlight;
        reflectedLight.directSpecular *= sunlight;`,
      );
  });

  const view = createPlanetView(body, store, { material });
  const plumes = createPlumes();
  view.spin.add(plumes.mesh);
  view.plumes = plumes;
  view.uniforms = uniforms;

  const sunLocal = new THREE.Vector3();
  const camLocal = new THREE.Vector3();
  view.extras.push((frame, { sunWorld }) => {
    const light = enceladusLight(frame.jd);
    uniforms.sunlight.value = light.sunlight;
    uniforms.saturnShine.value = SATURNSHINE * light.saturnPhase;
    uniforms.saturnDirView.value.fromArray(eclToScene(light.toSaturn)).transformDirection(frame.camera.matrixWorldInverse);
    view.spin.worldToLocal(sunLocal.copy(sunWorld)).normalize();
    view.spin.worldToLocal(camLocal.copy(frame.camera.position));
    plumes.update({
      timeS: frame.timeS,
      sunLocal,
      camLocal,
      strength: plumeActivity(frame.jd),
      sunlight: light.sunlight,
    });
  });
  return view;
}
