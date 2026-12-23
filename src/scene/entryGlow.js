import * as THREE from 'three';
import { addShaderPatch } from './atmosphere.js';
import { createFlame } from './launchFlame.js';

const HALO_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float radius; // m
varying vec2 vAt;
void main() {
  vAt = position.xy;
  vec4 middle = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  middle.xy += position.xy * radius * length(modelMatrix[1].xyz);
  gl_Position = projectionMatrix * middle;
  #include <logdepthbuf_vertex>
}
`;
const HALO_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float strength;
varying vec2 vAt;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(vAt);
  float glow = (0.75 * exp(-14.0 * d * d) + 0.25 * exp(-4.0 * d * d)) * (1.0 - smoothstep(0.5, 1.0, d));
  gl_FragColor = vec4(vec3(1.0, 0.42, 0.24) * glow * strength, 1.0);
}
`;

/**
 * The glow of a craft falling into the air: its `materials` shine where they
 * meet it, a halo hangs round it and a wake streams out behind. `group` goes
 * where the craft is, its axes the scene's, in metres. `set({ strength, ahead, seconds })`:
 * `ahead` is a unit vector (scene) the way it flies.
 */
export function createEntryGlow(materials) {
  const heat = { value: 0 }, heatFrom = { value: new THREE.Vector3(0, 0, 1) }; // in the camera's axes
  for (const material of materials) {
    addShaderPatch(material, 'entryHeat', (shader) => {
      shader.uniforms.entryHeat = heat;
      shader.uniforms.entryFrom = heatFrom;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float entryHeat;\nuniform vec3 entryFrom;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float into = max(dot(normal, entryFrom), 0.0);
            totalEmissiveRadiance += entryHeat * (vec3(1.0, 0.2, 0.04) * pow(into, 1.8) + vec3(1.0, 0.6, 0.3) * pow(into, 7.0));
          }`);
    });
  }
  const group = new THREE.Group();
  const uniforms = { radius: { value: 58 }, strength: { value: 0 } };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const halo = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  const wake = createFlame({ core: [1.6, 0.8, 0.5], fringe: [0.9, 0.24, 0.2], flicker: 0.9, falloff: 1.7 });
  group.add(halo, wake.mesh);
  const back = new THREE.Vector3(0, 1, 0);
  const way = new THREE.Vector3();
  return {
    group,
    set({ strength, ahead, seconds, camera }) {
      group.visible = strength > 0.001;
      heat.value = 0.85 * strength;
      if (!group.visible) return;
      way.fromArray(ahead);
      heatFrom.value.copy(way).transformDirection(camera.matrixWorldInverse);
      uniforms.strength.value = 0.24 * strength;
      wake.mesh.quaternion.setFromUnitVectors(back, way);
      wake.set({ reach: 420, halfWidth: 13, spread: 0.55, strength: 0.3 * strength, seconds });
    },
  };
}
