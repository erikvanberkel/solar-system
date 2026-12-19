import * as THREE from 'three';
import { createPlanetView, surfaceMaterial } from './planet.js';
import { addShaderPatch } from './atmosphere.js';

/**
 * Mars: a planet whose globe can have a round hole cut in it, for a crater's
 * detailed ground to sit in (see craterGround.js). The globe is divided finely,
 * so that it sags little between its corners and the ground's edge meets it.
 * `view.setHole({ dir, cosAngle })` cuts the hole (as from capFor in
 * src/astro/marsFixed.js); `view.setHole(null)` closes it.
 */
export function createMarsView(body, store) {
  const material = surfaceMaterial(body, store);
  const uniforms = {
    holeDir: { value: new THREE.Vector3(1, 0, 0) },
    holeCos: { value: 2 }, // no direction is this close to the hole's centre: no hole
  };
  addShaderPatch(material, 'hole', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHolePos;')
      // The sphere's own point, before the globe is flattened.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHolePos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 holeDir;\nuniform float holeCos;\nvarying vec3 vHolePos;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (dot(normalize(vHolePos), holeDir) > holeCos) discard;');
  });

  const view = createPlanetView(body, store, { material, segments: [512, 256] });
  view.setHole = (hole) => {
    if (hole) uniforms.holeDir.value.fromArray(hole.dir);
    uniforms.holeCos.value = hole ? hole.cosAngle : 2;
  };
  return view;
}
