import * as THREE from 'three';
import { GEYSERS, RISING, RADIUS_KM, geyserFrame, geyserGrains } from '../astro/triton.js';
import { KM_PER_UNIT } from './units.js';

// Seconds a grain's whole rise and drift take on screen.
const LIFE_S = 40;
const HIDE_BEYOND_KM = 1e5;
const N = GEYSERS.length;

// Dark dust, so it is blended over the ground rather than added as light. The
// same grains are drawn twice: aloft, and as their shadow on the ice below.
// Positions are worked out in km in the body frame; grainPlace in astro/triton.js
// is the same path.
const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 grain;            // geyser, start (0..1), offsets across and up (-1..1)
uniform float timeS;
uniform vec3 up[${N}];
uniform vec3 west[${N}];
uniform vec3 north[${N}];
uniform vec2 size[${N}];         // column height, trail length (km)
uniform vec3 sunLocal;
uniform float sunlight;
uniform float viewportHeight;
uniform float shadow;            // 1 for the shadow pass
varying vec2 vCorner;
varying vec4 vColour;

const float R = ${RADIUS_KM.toFixed(1)};

void main() {
  int g = int(grain.x + 0.5);
  float age = fract(timeS / ${LIFE_S.toFixed(1)} + grain.y);
  float rising = min(1.0, age / ${RISING.toFixed(3)});
  float drift = max(0.0, (age - ${RISING.toFixed(3)}) / ${(1 - RISING).toFixed(3)});
  float height = size[g].x * (1.0 - (1.0 - rising) * (1.0 - rising)) + grain.w * 1.2 * sqrt(drift);
  // When the grain left the ground. Grains that left together stay together, so
  // gusts show as puffs and kinks that travel down the trail.
  float born = timeS / ${LIFE_S.toFixed(1)} - age + float(g) * 0.37;
  float sway = sin(born * 43.0) + 0.6 * sin(born * 101.0 + 1.7);
  float puff = 0.65 + 0.35 * sin(born * 67.0 + 0.5) * sin(born * 29.0);
  float across = grain.z * (0.4 + 11.0 * sqrt(drift)) + sway * 2.2 * drift;
  float turn = size[g].y * drift / R;   // the wind follows the curve of the moon
  vec3 over = up[g] * cos(turn) + west[g] * sin(turn);
  vec3 p = over * (R + max(height, 0.0)) + north[g] * across;

  float width = 0.55 + 4.5 * sqrt(drift);
  float opacity = mix(0.32, 0.085 * puff, smoothstep(0.0, 0.06, drift)) * (1.0 - drift) * smoothstep(0.0, 0.01, age);
  float daylight = smoothstep(-0.05, 0.25, dot(over, sunLocal)) * sunlight;

  if (shadow > 0.5) {
    // Follow the sunlight from the grain down to the ground.
    float ground = R + 0.35;
    float along = dot(p, sunLocal);
    float inside = along * along - (dot(p, p) - ground * ground);
    float reach = along - sqrt(max(inside, 0.0));
    float hits = step(0.0, inside) * step(0.0, along);
    p -= sunLocal * reach;
    over = normalize(p);
    opacity *= 0.5 * hits * daylight;
  }

  vec4 head = modelViewMatrix * vec4(p / ${KM_PER_UNIT.toFixed(1)}, 1.0);
  float pixel = -head.z * 2.0 / (projectionMatrix[1][1] * viewportHeight);
  float w = width / ${KM_PER_UNIT.toFixed(1)};
  float wide = max(w, pixel);
  opacity *= (w * w) / (wide * wide);

  vec3 corner;
  if (shadow > 0.5) {
    // Lying flat on the ground.
    vec3 a = normalize(cross(over, north[g]));
    vec3 b = cross(over, a);
    vec3 q = p + (a * position.x + b * position.y) * (wide * ${KM_PER_UNIT.toFixed(1)});
    corner = (modelViewMatrix * vec4(q / ${KM_PER_UNIT.toFixed(1)}, 1.0)).xyz;
  } else {
    corner = head.xyz + vec3(position.xy * wide, 0.0);
  }

  vCorner = position.xy;
  // Sunlit dust is a dull grey-brown; its shadow is just darkness.
  vec3 colour = shadow > 0.5 ? vec3(0.0) : vec3(0.075, 0.062, 0.055) * (0.05 + 0.95 * daylight);
  vColour = vec4(colour, opacity);
  gl_Position = projectionMatrix * vec4(corner, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vCorner;
varying vec4 vColour;
void main() {
  #include <logdepthbuf_fragment>
  float d = dot(vCorner, vCorner);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vColour.rgb, vColour.a * exp(-2.5 * d) * (1.0 - d));
}
`;

/** Triton's geysers; add to the moon's spin group. */
export function createGeysers() {
  const grains = geyserGrains();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('grain', new THREE.InstancedBufferAttribute(grains.grain, 4));
  geometry.instanceCount = grains.count;

  const frames = GEYSERS.map(geyserFrame);
  const vectors = (key) => frames.map((f) => new THREE.Vector3(...f[key]));
  const shared = {
    timeS: { value: 0 },
    up: { value: vectors('up') },
    west: { value: vectors('west') },
    north: { value: vectors('north') },
    size: { value: GEYSERS.map((g) => new THREE.Vector2(g.heightKm, g.trailKm)) },
    sunLocal: { value: new THREE.Vector3(1, 0, 0) },
    sunlight: { value: 1 },
    viewportHeight: { value: 1000 },
  };
  const buffer = new THREE.Vector2();

  const group = new THREE.Group();
  group.name = 'geysers';
  // The shadow first, then the dust over it.
  for (const shadow of [1, 0]) {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared, shadow: { value: shadow } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // the shader moves the grains
    mesh.renderOrder = shadow ? 2.1 : 2.2; // over the haze
    mesh.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      shared.viewportHeight.value = target ? target.height : renderer.getDrawingBufferSize(buffer).y;
    };
    group.add(mesh);
  }

  return {
    mesh: group,
    /** `sunLocal` (unit) and `camLocal` (scene units) are in the moon's spin frame. */
    update({ timeS, sunLocal, camLocal, sunlight }) {
      group.visible = camLocal.length() * KM_PER_UNIT < HIDE_BEYOND_KM;
      shared.timeS.value = timeS;
      shared.sunLocal.value.copy(sunLocal);
      shared.sunlight.value = sunlight;
    },
  };
}
