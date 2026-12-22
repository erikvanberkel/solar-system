import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

const AIR_KM = 8; // the height over which the air thins to a third
const EARTH_KM = 6371;

/**
 * How the air near a launch looks, for the sky and for the ground through it:
 * GLSL giving, for an amount of air passed (1 is straight up from the ground),
 * the share of light it takes out per colour. Blue goes first, so a little air is blue and much of it white.
 */
export const AIR_GLSL = /* glsl */ `
const vec3 AIR_TAKES = vec3(0.055, 0.13, 0.31);
const vec3 HAZE_TAKES = vec3(0.045);
vec3 throughAir(float air) { return exp(-(AIR_TAKES + HAZE_TAKES) * air); }
const vec3 AIR_LIGHT = vec3(0.80, 0.90, 1.0);
`;

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 up;
uniform vec3 toSun;
uniform float heightKm;
varying vec3 vDir;
${AIR_GLSL}
// The air along a line of sight from the ground, rising at the sine m: 38 times straight up at the horizon.
float airmass(float m) { return 1.0 / (m + 0.0263 * exp(-11.0 * m)); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vDir);
  float m = dot(dir, up);
  float here = exp(-heightKm / ${AIR_KM.toFixed(1)});
  float air;
  if (m >= 0.0) air = here * airmass(m);
  else {
    // Dipping below level and out again past its lowest point.
    float lowest = (${EARTH_KM.toFixed(1)} + heightKm) * sqrt(max(1.0 - m * m, 0.0)) - ${EARTH_KM.toFixed(1)};
    air = 2.0 * exp(-max(lowest, 0.0) / ${AIR_KM.toFixed(1)}) * 38.0 - here * airmass(-m);
  }
  vec3 scattered = 1.0 - throughAir(max(air, 0.0));
  float toward = max(dot(dir, toSun), 0.0);
  vec3 light = AIR_LIGHT * scattered * (0.72 + 0.28 * toward * toward);
  // The glare round the Sun, from haze near the ground.
  light += vec3(1.0, 0.93, 0.8) * here * (0.35 * pow(toward, 40.0) + 1.4 * pow(toward, 900.0) + 30.0 * smoothstep(0.99994, 0.99998, toward));
  float veil = clamp(max(scattered.b, scattered.r) * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(light, veil);
}
`;

/** The sky as seen from inside the air, blue by day and thinning to black space: a dome round the camera, behind everything near Earth. */
export function createLaunchSky() {
  const uniforms = { up: { value: new THREE.Vector3(0, 1, 0) }, toSun: { value: new THREE.Vector3(1, 0, 0) }, heightKm: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, transparent: true, depthWrite: false,
    // The dome's own light over what shows through it.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3e5 / KM_PER_UNIT, 48, 32), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    mesh,
    /** `up` and `toSun` are unit vectors in the scene; `heightKm` the camera's height over the ground. */
    update({ cameraPosition, up, toSun, heightKm }) {
      mesh.position.copy(cameraPosition);
      uniforms.up.value.copy(up);
      uniforms.toSun.value.copy(toSun);
      uniforms.heightKm.value = Math.max(0, heightKm);
    },
  };
}
