import * as THREE from 'three';
import { NOISE_GLSL } from './shaders/noise.glsl.js';
import { KM_PER_UNIT } from './units.js';
import { createTextureSwitcher } from './textures.js';

const SURFACE_MAX = '1.2'; // the surface's brightest, under the bloom threshold

const SURFACE_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vObjDir;
varying vec3 vNormalView;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vObjDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const SURFACE_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D map;
uniform float timeS;
varying vec2 vUv;
varying vec3 vObjDir;
varying vec3 vNormalView;
varying vec3 vViewPos;
${NOISE_GLSL}

// Noise octave faded out once it gets finer than a pixel (avoids shimmer from far away).
float detail(vec3 p, float freq, int oct) {
  vec3 q = p * freq;
  float w = length(fwidth(q));
  return fbm(q, oct) * (1.0 - smoothstep(0.3, 1.0, w));
}

void main() {
  #include <logdepthbuf_fragment>
  vec3 p = vObjDir;
  float t = timeS;

  // Slow plasma flows distort the photosphere map.
  vec3 q = p * 3.0 + vec3(0.0, t * 0.015, t * 0.01);
  vec2 warp = vec2(snoise(q), snoise(q + 17.3)) * 0.003;
  // The map's contrast is eased, so its brightest patches do not burn out to white.
  vec3 base = pow(texture2D(map, vUv + warp).rgb, vec3(0.8));

  // Granulation and larger convection cells, drifting over time.
  float cells = detail(p + vec3(t * 0.004), 12.0, 3);
  float gran = detail(p + vec3(0.0, t * 0.01, 0.0), 70.0, 3);
  float bright = 1.0 + 0.10 * cells + 0.14 * gran;

  // Limb darkening: the edge is cooler, darker and redder.
  float mu = clamp(dot(normalize(vNormalView), normalize(-vViewPos)), 0.0, 1.0);
  float limb = 1.0 - 0.62 * (1.0 - pow(mu, 0.8));
  vec3 tint = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.97, 0.9), pow(mu, 0.45));

  vec3 col = base * bright * limb * tint * 1.5;
  // Held just under the brightness at which the picture starts to glow (see renderer.js):
  // the glow round the Sun is the corona's, and none of it is smeared back over the surface.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(col * min(1.0, ${SURFACE_MAX} / luma), 1.0);
}
`;

const CORONA_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const CORONA_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float timeS;
uniform float sunFrac;   // sun radius as a fraction of the quad half-size
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float x = max(r / sunFrac, 1.0);            // distance in solar radii
  float a = atan(p.y, p.x);

  // Physical corona: bright inner glow falling off over a few radii, with streamers.
  float streamers = 0.65 + 0.35 * snoise(vec3(cos(a) * 2.5, sin(a) * 2.5, timeS * 0.03));
  float fine = 0.8 + 0.2 * snoise(vec3(cos(a) * 9.0, sin(a) * 9.0, timeS * 0.05));
  float corona = 0.75 * exp(-(x - 1.0) * 5.0) + 0.22 * exp(-(x - 1.0) * 1.6) * streamers * fine;

  // Star glare in screen terms: dominates when the Sun is small on screen.
  float glare = (0.5 * exp(-r * 9.0) + 0.12 * exp(-r * 3.0)) * (1.0 - smoothstep(0.01, 0.2, sunFrac));

  float fade = 1.0 - smoothstep(0.75, 1.0, r);
  vec3 col = vec3(1.0, 0.82, 0.6) * (corona + glare) * fade;
  gl_FragColor = vec4(col, 1.0);
}
`;

/** The Sun: animated photosphere, corona/glare billboard and the system's light. */
export function createSunView(body, store) {
  const group = new THREE.Group();
  group.name = 'sun';
  const spin = new THREE.Group();
  group.add(spin);
  const radius = body.radiusKm / KM_PER_UNIT;

  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: store.get(body.textures.map.lo) }, timeS: { value: 0 } },
    vertexShader: SURFACE_VERTEX,
    fragmentShader: SURFACE_FRAGMENT,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), material);
  mesh.userData.bodyId = 'sun';
  spin.add(mesh);

  const coronaMaterial = new THREE.ShaderMaterial({
    uniforms: { timeS: { value: 0 }, sunFrac: { value: 1 / 6 } },
    vertexShader: CORONA_VERTEX,
    fragmentShader: CORONA_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), coronaMaterial);
  corona.renderOrder = 1;
  group.add(corona);

  // At this strength a surface facing the Sun shows exactly the colour of its map.
  const light = new THREE.PointLight(0xffffff, Math.PI, 0, 0);
  group.add(light);

  return {
    id: 'sun',
    body,
    group,
    spin,
    mesh,
    material,
    corona,
    light,
    pickables: [mesh],
    setTextureSet: createTextureSwitcher(store, [
      { set: body.textures.map, apply: (t) => { material.uniforms.map.value = t; } },
    ]),
    update({ timeS, camera }) {
      material.uniforms.timeS.value = timeS;
      coronaMaterial.uniforms.timeS.value = timeS;
      // Quad size in the group's (scaled) local units: 6 radii, but never
      // smaller than ~2.3° on screen so the Sun stays a bright star from afar.
      const scale = group.scale.x;
      const distLocal = camera.position.distanceTo(group.position) / scale;
      const half = Math.max(6 * radius, 0.04 * distLocal);
      corona.scale.setScalar(half);
      // Seen from close by, the Sun's edge lies in front of its centre and looks wider
      // than its radius there; the corona starts at the edge as seen.
      const seen = radius / Math.sqrt(Math.max(1 - (radius / distLocal) ** 2, 0.01));
      coronaMaterial.uniforms.sunFrac.value = seen / half;
      // Square to the line of sight, not to the screen: with the Sun off to one side,
      // a quad square to the screen would stand in front of the near edge of the disc.
      corona.lookAt(camera.position);
    },
  };
}
