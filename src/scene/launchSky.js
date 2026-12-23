import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';
import { RE_KM, smoothstep } from '../scale.js';

export const AIR_KM = 8; // the height over which the air thins to a third

const FULL_DAY = 0.36; // sine of the Sun's height (21 degrees) from which it is broad daylight
const LOW_SUN = new THREE.Color(0.62, 0.42, 0.3);
/** Sets `color` to what daylight is left, per colour, with the Sun at a sine `height` over the horizon: less and redder as it is lower. */
export function daylight(color, height) {
  return color.setRGB(1, 1, 1).lerp(LOW_SUN, 1 - smoothstep(0, FULL_DAY, height)).multiplyScalar(smoothstep(-0.12, 0.05, height));
}

/**
 * How the air near a launch looks, for the sky and for the ground through it:
 * GLSL giving, for an amount of air passed (1 is straight up from the ground),
 * the share of light it lets through per colour. Blue goes first, so a little air is blue and much of it white.
 * `airGlow` is the light the air itself sends, for the share it `scattered` and how nearly the Sun is ahead.
 */
export const AIR_GLSL = /* glsl */ `
const vec3 AIR_TAKES = vec3(0.055, 0.13, 0.31);
const vec3 HAZE_TAKES = vec3(0.045);
vec3 throughAir(float air) { return exp(-(AIR_TAKES + HAZE_TAKES) * air); }
vec3 airGlow(vec3 scattered, float toward) { return vec3(0.80, 0.90, 1.0) * scattered * (0.72 + 0.28 * toward * toward); }
const float AIR_KM = ${AIR_KM.toFixed(1)};
const float EARTH_KM = ${RE_KM.toFixed(1)};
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
uniform vec3 daylight;
varying vec3 vDir;
${AIR_GLSL}
// The air along a line of sight from the ground, rising at the sine m: 38 times straight up at the horizon.
float airmass(float m) { return 1.0 / (m + 0.0263 * exp(-11.0 * m)); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vDir);
  float m = dot(dir, up);
  float here = exp(-heightKm / AIR_KM);
  float air;
  if (m >= 0.0) air = here * airmass(m);
  else {
    // Dipping below level and out again past its lowest point.
    float lowest = (EARTH_KM + heightKm) * sqrt(max(1.0 - m * m, 0.0)) - EARTH_KM;
    air = 2.0 * exp(-max(lowest, 0.0) / AIR_KM) * 38.0 - here * airmass(-m);
  }
  vec3 scattered = 1.0 - throughAir(max(air, 0.0));
  float toward = max(dot(dir, toSun), 0.0);
  vec3 light = airGlow(scattered, toward);
  // The glare round the Sun, from haze near the ground.
  light += vec3(1.0, 0.93, 0.8) * here * (0.35 * pow(toward, 40.0) + 1.4 * pow(toward, 900.0) + 30.0 * smoothstep(0.99994, 0.99998, toward));
  float veil = clamp(max(scattered.b, scattered.r) * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(light * daylight, veil);
}
`;

/** The sky as seen from inside the air, blue by day and thinning to black space: a dome round the camera, behind everything near Earth. */
export function createLaunchSky() {
  const uniforms = { up: { value: new THREE.Vector3(0, 1, 0) }, toSun: { value: new THREE.Vector3(1, 0, 0) }, heightKm: { value: 0 }, daylight: { value: new THREE.Color(1, 1, 1) } };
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
    /** `up` and `toSun` are unit vectors in the scene; `heightKm` the camera's height over the ground, `sunHeight` the sine of the Sun's. */
    update({ cameraPosition, up, toSun, heightKm, sunHeight }) {
      mesh.position.copy(cameraPosition);
      uniforms.up.value.copy(up);
      uniforms.toSun.value.copy(toSun);
      uniforms.heightKm.value = Math.max(0, heightKm);
      daylight(uniforms.daylight.value, sunHeight);
    },
  };
}
