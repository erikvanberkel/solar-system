import { addShaderPatch } from './atmosphere.js';

/**
 * Lights a craft softly from beside the camera, as a film crew would: seen from
 * its shaded side it is otherwise a black shape. Gives the uniform of its strength.
 */
export function addFill(materials) {
  const fill = { value: 0 };
  for (const material of materials) {
    addShaderPatch(material, 'tourFill', (shader) => {
      shader.uniforms.tourFill = fill;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float tourFill;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * tourFill * (0.15 + 1.1 * pow(max(dot(normal, normalize(vec3(-0.55, 0.6, 0.58))), 0.0), 1.5));`);
    });
  }
  return fill;
}
