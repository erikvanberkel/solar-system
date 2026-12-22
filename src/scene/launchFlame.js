import * as THREE from 'three';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float reach;       // m
uniform float halfWidth;   // m
varying vec2 vAt;          // across (-1 to 1) and along (0 at the nozzle, 1 at the tip)
void main() {
  vec4 foot = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 tip = modelViewMatrix * vec4(0.0, -reach, 0.0, 1.0);
  vec3 axis = normalize(tip.xyz - foot.xyz);
  vec3 side = cross(axis, normalize(-foot.xyz));
  float seen = length(side);
  side = seen > 1e-3 ? side / seen : vec3(1.0, 0.0, 0.0);
  float scale = length(modelMatrix[1].xyz);
  vAt = vec2(position.x, position.y);
  // Seen end on it would be a line: never shorter than it is wide.
  vec3 along = (tip.xyz - foot.xyz) * position.y - axis * halfWidth * scale * 0.4 * (1.0 - seen);
  vec3 corner = foot.xyz + along + side * position.x * halfWidth * scale;
  gl_Position = projectionMatrix * vec4(corner, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float seconds;
uniform float strength;
uniform float spread;      // how much of the width it fills at the nozzle, 0 to 1
uniform vec3 core;
uniform vec3 fringe;
uniform float flicker;
uniform float falloff;
varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  #include <logdepthbuf_fragment>
  float along = clamp(vAt.y, 0.0, 1.0); // smoothing the edges samples a little outside them
  float wide = mix(spread, 1.0, pow(along, 0.55));
  float n = noise(vec2(vAt.x * 5.0 + 3.0, along * 9.0 - seconds * 26.0)) * 0.6 + noise(vec2(vAt.x * 13.0, along * 24.0 - seconds * 55.0)) * 0.4;
  float across = abs(vAt.x) / wide + flicker * (n - 0.5) * (0.25 + along);
  float body = 1.0 - smoothstep(0.15, 1.0, across);
  float fade = pow(1.0 - along, falloff) * smoothstep(0.0, 0.015, along);
  float heat = body * fade * (1.0 - flicker * 0.45 * n);
  vec3 col = mix(fringe, core, smoothstep(0.12, 0.75, heat));
  gl_FragColor = vec4(col * heat * strength, 1.0);
}
`;

/** A rocket's flame, from its own origin down its -Y axis, in metres; `look` as the shader's uniforms. */
export function createFlame({ core, fringe, flicker, falloff }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const uniforms = {
    reach: { value: 60 }, halfWidth: { value: 5 }, seconds: { value: 0 }, strength: { value: 1 }, spread: { value: 0.3 },
    core: { value: new THREE.Vector3(...core) }, fringe: { value: new THREE.Vector3(...fringe) }, flicker: { value: flicker }, falloff: { value: falloff },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return {
    mesh,
    set({ reach, halfWidth, spread, strength, seconds }) {
      mesh.visible = strength > 0.001;
      Object.entries({ reach, halfWidth, spread, strength, seconds }).forEach(([k, v]) => { uniforms[k].value = v; });
    },
  };
}
