import * as THREE from 'three';
import { asOverlay } from './overlay.js';
import { KM_PER_UNIT } from './units.js';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormalView;
varying vec3 vToEye;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vToEye = -at.xyz;
  gl_Position = projectionMatrix * at;
  #include <logdepthbuf_vertex>
}
`;
const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float strength;
varying vec3 vNormalView;
varying vec3 vToEye;
void main() {
  #include <logdepthbuf_fragment>
  // Seen through like a soap bubble: brightest round its edge.
  float edge = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vToEye))), 3.0);
  gl_FragColor = vec4(vec3(0.32, 0.5, 1.0) * (0.018 + 0.42 * edge) * strength, 1.0);
}
`;

/**
 * The bubble of particles the Sun blows round itself, as a see-through ball
 * `radiusKm` in radius round the Sun. Its true shape is not known; both
 * Voyagers came out of it at about 120 times Earth's distance.
 */
export function createHeliosphere(radiusKm) {
  const strength = { value: 0 };
  const mesh = asOverlay(new THREE.Mesh(
    new THREE.SphereGeometry(radiusKm / KM_PER_UNIT, 128, 64),
    new THREE.ShaderMaterial({
      uniforms: { strength }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  ));
  mesh.visible = false;
  return {
    mesh,
    /** `share` is how strongly it shows, 0 to 1; `sunPosition` where the Sun is drawn. */
    update(share, sunPosition) {
      mesh.visible = share > 0;
      strength.value = share;
      mesh.position.copy(sunPosition);
    },
  };
}
