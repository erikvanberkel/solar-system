import { addShaderPatch } from './atmosphere.js';
import { NOISE_GLSL } from './shaders/noise.glsl.js';

// Illustrative fine grain. These bodies have solid surfaces visible in the app.
const SOLID = new Set(['earth', 'moon', 'mercury', 'mars', 'io', 'europa', 'ganymede',
  'callisto', 'phobos', 'deimos', 'mimas', 'enceladus', 'tethys', 'dione', 'rhea',
  'iapetus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'triton', 'pluto', 'charon']);

/** Add illustrative grain only when a pixel covers a small enough area of ground. */
export function addSurfaceDetail(material, body) {
  if (!SOLID.has(body.id)) return;
  const radius = { value: body.equatorialRadiusKm };
  addShaderPatch(material, 'surfaceDetail', (shader) => {
    shader.uniforms.detailRadiusKm = radius;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailDir = normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDetailDir;\nuniform float detailRadiusKm;\n${NOISE_GLSL}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        {
          vec3 ground = normalize(vDetailDir) * detailRadiusKm;
          vec3 q = ground / 0.8;
          float footprint = length(fwidth(q));
          float visible = 1.0 - smoothstep(0.25, 0.9, footprint);
          if (visible > 0.0) {
            float grain = snoise(q) * visible;
            vec3 fine = q * 5.0 + vec3(7.1, 3.4, 1.8);
            float fineVisible = 1.0 - smoothstep(0.25, 0.9, length(fwidth(fine)));
            grain += 0.4 * snoise(fine) * fineVisible;
            // Preserve the smooth appearance of oceans on Earth.
            float land = ${body.id === 'earth' ? '1.0 - smoothstep(0.0, 0.08, diffuseColor.b - max(diffuseColor.r, diffuseColor.g))' : '1.0'};
            diffuseColor.rgb *= 1.0 + 0.09 * grain * land;
          }
        }`);
  });
}
