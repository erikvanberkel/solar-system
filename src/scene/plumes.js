import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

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
uniform float gm;             // the moon's gravity, km3/s2
uniform float radius;         // the moon's, km
uniform float flightRate;     // seconds of flight shown per real second
uniform float widthKm;        // a grain's streak at the surface
uniform float spread;         // growth of that width per km climbed
uniform float thinning;       // how fast widening dims it
uniform float fadeHeightKm;   // height over which the plume dies away
uniform float brightness;
varying vec2 vCorner;
varying float vLight;

const int STEPS = 16;

vec3 pull(vec3 p) {
  float r = length(p);
  return -gm * p / (r * r * r);
}

void main() {
  float life = grain.z;
  float age = fract(timeS * flightRate / life + grain.x) * life;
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
  float width = widthKm + spread * height;
  float fade = smoothstep(0.0, 25.0, age) * (1.0 - smoothstep(0.7, 1.0, age / life));
  float density = pow(widthKm / width, thinning) * exp(-height / fadeHeightKm);

  // Ice grains scatter sunlight forward: far brighter seen against the Sun.
  vec3 toCamera = normalize(camLocalKm - p);
  float forward = 0.5 + 0.5 * dot(-sunLocal, toCamera);
  float phase = 0.3 + 2.2 * forward * forward * forward * forward;
  // The moon's own shadow.
  float along = dot(p, sunLocal);
  float lit = along < 0.0 ? smoothstep(radius * 0.98, radius * 1.03, length(p - sunLocal * along)) : 1.0;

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
  vLight = brightness * grain.y * strength * density * fade * phase * (0.02 + 0.98 * lit * sunlight) * shrink;
  vec3 corner = head.xyz + across * (position.x * wide) + up * (position.y * tall);
  gl_Position = projectionMatrix * vec4(corner, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
varying vec2 vCorner;
varying float vLight;
void main() {
  #include <logdepthbuf_fragment>
  float d = dot(vCorner, vCorner);
  if (d > 1.0) discard;
  float soft = exp(-3.5 * d) * (1.0 - d);
  gl_FragColor = vec4(color * vLight * soft, 1.0);
}
`;

/**
 * Plumes thrown from a moon's surface; add to its spin group. `grains` comes from
 * the moon's plumeGrains. `style`: { gm, radiusKm, color, brightness, widthKm,
 * spread, thinning, fadeHeightKm, flightRate }, as the shader's uniforms of those
 * names. The plumes flow at that steady pace whatever the clock does: at an hour
 * a second they would only flicker.
 */
export function createPlumes(grains, style) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['origin', 'velocity', 'grain']) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(grains[name], 3));
  }
  geometry.instanceCount = grains.count;

  const { color, radiusKm, ...look } = style;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...Object.fromEntries(Object.entries(look).map(([name, value]) => [name, { value }])),
      radius: { value: radiusKm },
      color: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace) },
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
