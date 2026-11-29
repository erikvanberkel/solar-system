import * as THREE from 'three';
import { plumeGrains, GM_KM3_S2 } from '../astro/enceladus.js';
import { KM_PER_UNIT } from './units.js';

// Seconds of a grain's flight shown per real second. The jets flow at this steady
// pace whatever the clock does: at an hour a second they would only flicker.
const FLIGHT_RATE = 150;
const BRIGHTNESS = 0.09;
const HIDE_BEYOND_KM = 2e6;

// Worked in the body frame (+Y north pole), in km until the last step. Each grain
// is a small streak lying along the way it is moving.
const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 origin;
attribute vec3 velocity;
attribute vec3 grain;           // start (0..1), brightness, flight time (s)
uniform float timeS;
uniform vec3 sunLocal;
uniform vec3 camLocalKm;
uniform float strength;
uniform float sunlight;
uniform float viewportHeight;
varying vec2 vCorner;
varying float vLight;

const float MU = ${GM_KM3_S2.toFixed(4)};
const float RADIUS = 250.0;
const int STEPS = 16;

vec3 pull(vec3 p) {
  float r = length(p);
  return -MU * p / (r * r * r);
}

void main() {
  float life = grain.z;
  float age = fract(timeS * ${FLIGHT_RATE.toFixed(1)} / life + grain.x) * life;
  vec3 p = origin;
  vec3 v = velocity;
  float dt = age / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    v += pull(p) * (0.5 * dt);
    p += v * dt;
    v += pull(p) * (0.5 * dt);
  }
  float height = max(length(p) - length(origin), 0.0);

  // A grain spreads and thins as it climbs; it appears and disappears gently.
  float width = 1.3 + 0.05 * height;
  float fade = smoothstep(0.0, 25.0, age) * (1.0 - smoothstep(0.7, 1.0, age / life));
  float density = pow(1.3 / width, 0.8) * exp(-height / 260.0);

  // Ice grains scatter sunlight forward: far brighter seen against the Sun.
  vec3 toCamera = normalize(camLocalKm - p);
  float forward = 0.5 + 0.5 * dot(-sunLocal, toCamera);
  float phase = 0.3 + 2.2 * forward * forward * forward * forward;
  // The moon's own shadow.
  float along = dot(p, sunLocal);
  float lit = along < 0.0 ? smoothstep(RADIUS - 5.0, RADIUS + 8.0, length(p - sunLocal * along)) : 1.0;

  vec4 head = modelViewMatrix * vec4(p / ${KM_PER_UNIT.toFixed(1)}, 1.0);
  vec3 view = normalize(-head.xyz);
  vec3 heading = normalize(mat3(modelViewMatrix) * v);
  vec3 across = cross(heading, view);
  float sideways = length(across);   // 0 when the grain flies straight at the camera
  across = sideways > 1e-4 ? across / sideways : vec3(1.0, 0.0, 0.0);
  vec3 up = cross(view, across);

  float w = width / ${KM_PER_UNIT.toFixed(1)};
  float l = w * mix(1.0, 3.5, sideways);
  // Never thinner than a pixel or so; what is widened is dimmed to match.
  float pixel = -head.z * 2.0 / (projectionMatrix[1][1] * viewportHeight);
  float wide = max(w, pixel);
  float tall = max(l, pixel);
  float shrink = (w * l) / (wide * tall);

  vCorner = position.xy;
  vLight = ${BRIGHTNESS.toFixed(3)} * grain.y * strength * density * fade * phase * (0.02 + 0.98 * lit * sunlight) * shrink;
  vec3 corner = head.xyz + across * (position.x * wide) + up * (position.y * tall);
  gl_Position = projectionMatrix * vec4(corner, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vCorner;
varying float vLight;
void main() {
  #include <logdepthbuf_fragment>
  float d = dot(vCorner, vCorner);
  if (d > 1.0) discard;
  float soft = exp(-3.5 * d) * (1.0 - d);
  gl_FragColor = vec4(vec3(0.74, 0.86, 1.0) * vLight * soft, 1.0);
}
`;

/** The jets of ice and vapour from Enceladus' south pole; add to the moon's spin group. */
export function createPlumes() {
  const grains = plumeGrains();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['origin', 'velocity', 'grain']) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(grains[name], 3));
  }
  geometry.instanceCount = grains.count;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      timeS: { value: 0 },
      sunLocal: { value: new THREE.Vector3(1, 0, 0) },
      camLocalKm: { value: new THREE.Vector3() },
      strength: { value: 1 },
      sunlight: { value: 1 },
      viewportHeight: { value: 1000 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'plumes';
  mesh.frustumCulled = false; // the shader moves the grains
  mesh.renderOrder = 2;
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    material.uniforms.viewportHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
  };

  return {
    mesh,
    /** `sunLocal` (unit) and `camLocal` (scene units) are in the moon's spin frame. */
    update({ timeS, sunLocal, camLocal, strength, sunlight }) {
      const u = material.uniforms;
      mesh.visible = camLocal.length() * KM_PER_UNIT < HIDE_BEYOND_KM;
      u.timeS.value = timeS;
      u.sunLocal.value.copy(sunLocal);
      u.camLocalKm.value.copy(camLocal).multiplyScalar(KM_PER_UNIT);
      u.strength.value = strength;
      u.sunlight.value = sunlight;
    },
  };
}
