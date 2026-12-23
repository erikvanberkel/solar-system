import * as THREE from 'three';

const FAR = 1000; // scene units: beyond every craft, and nothing else is in these pictures
const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;
const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D before;
uniform sampler2D after;
uniform float share;
uniform float strength;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec2 d = abs(2.0 * vUv - 1.0);
  // Its edges fade into the black of the sky.
  float edge = (1.0 - smoothstep(0.62, 1.0, d.x)) * (1.0 - smoothstep(0.62, 1.0, d.y));
  gl_FragColor = vec4(mix(texture2D(before, vUv).rgb, texture2D(after, vUv).rgb, share) * edge * strength, 1.0);
}
`;

/**
 * A square picture of a small part of the sky, `widthDeg` across in the direction
 * `toward` (unit vector, scene), which can turn from the texture `before` into `after`.
 */
export function createSkyPicture({ before, after, toward, widthDeg }) {
  const uniforms = { before: { value: before }, after: { value: after }, share: { value: 0 }, strength: { value: 0 } };
  const width = 2 * FAR * Math.tan((widthDeg * Math.PI) / 360);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width), new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  const way = new THREE.Vector3().fromArray(toward).multiplyScalar(FAR);
  return {
    mesh,
    /** Each frame: how bright it is, and how far it has turned into the second picture (both 0 to 1). */
    update({ strength, share }, camera) {
      mesh.visible = strength > 0;
      uniforms.strength.value = strength;
      uniforms.share.value = share;
      mesh.position.copy(camera.position).add(way);
      mesh.quaternion.copy(camera.quaternion);
    },
  };
}
