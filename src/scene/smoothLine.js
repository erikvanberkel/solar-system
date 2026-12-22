import * as THREE from 'three';
import { asOverlay } from './overlay.js';

// One segment of the line: x runs along it (0 at its start, 1 at its end),
// y across it (−1 … 1).
const QUAD = new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]);
const QUAD_INDEX = [0, 1, 2, 0, 2, 3];
const FEATHER_PX = 1; // the width over which each edge fades out

const cap = (s) => s[0].toUpperCase() + s.slice(1);

const vertexShader = (floats) => /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec2 resolution; // of the picture being drawn, pixels
uniform float coreHalf; // half the line's width, pixels
attribute vec3 instanceStart;
attribute vec3 instanceEnd;
${floats.map((f) => `attribute float ${f}Start;\nattribute float ${f}End;\nvarying float v${cap(f)};`).join('\n')}
varying float vAcross; // pixels from the middle of the line

void main() {
  vec4 a = modelViewMatrix * vec4(instanceStart, 1.0);
  vec4 b = modelViewMatrix * vec4(instanceEnd, 1.0);
  // A segment that runs behind the eye is cut off just in front of it.
  float nearZ = -0.5 * projectionMatrix[3][2] / projectionMatrix[2][2];
  if (a.z > nearZ && b.z < nearZ) a = mix(b, a, (nearZ - b.z) / (a.z - b.z));
  else if (b.z > nearZ && a.z < nearZ) b = mix(a, b, (nearZ - a.z) / (b.z - a.z));

  vec4 ca = projectionMatrix * a;
  vec4 cb = projectionMatrix * b;
  vec2 along = (cb.xy / cb.w - ca.xy / ca.w) * resolution;
  float l = length(along);
  // A segment with no length on screen gets no width either: it draws nothing.
  vec2 across = l > 1e-6 ? vec2(-along.y, along.x) / l : vec2(0.0);
  float reach = coreHalf + ${(FEATHER_PX / 2).toFixed(1)};

  vec4 clip = position.x < 0.5 ? ca : cb;
  clip.xy += across * (position.y * reach * 2.0) / resolution * clip.w;
  gl_Position = clip;
  vAcross = position.y * reach;
  ${floats.map((f) => `v${cap(f)} = mix(${f}Start, ${f}End, position.x);`).join('\n  ')}
  #include <logdepthbuf_vertex>
}
`;

const fragmentShader = (floats, shade) => /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float opacity;
uniform float coreHalf;
${floats.map((f) => `varying float v${cap(f)};`).join('\n')}
varying float vAcross;

void main() {
  // Full strength in the middle, fading out over a pixel at each edge. A line
  // thinner than a pixel comes out fainter instead of broken.
  float alpha = opacity * (1.0 - smoothstep(coreHalf - ${(FEATHER_PX / 2).toFixed(1)}, coreHalf + ${(FEATHER_PX / 2).toFixed(1)}, abs(vAcross)));
  ${shade}
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(color, alpha);
}
`;

/**
 * A line through up to `capacity` points, drawn as a ribbon of even width on
 * screen with soft edges, so it is smooth at any angle and does not shimmer as
 * it moves (a plain GL line is one hard pixel wide). Write the points into
 * `positions` (x, y, z each, scene units) and call `commit(count)`.
 *
 * `floats` names extra numbers kept per point, each an array on `values`; the
 * fragment shader gets them as varyings (`ahead` → `vAhead`), for `shade`: GLSL
 * that may change `alpha` or discard.
 *
 * Every such line is an overlay (see overlay.js): the cinematic view leaves it out.
 */
export function createSmoothLine({ capacity, color, opacity = 1, widthPx = 1.3, floats = [], shade = '' }) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(QUAD_INDEX);
  geometry.setAttribute('position', new THREE.BufferAttribute(QUAD, 3));

  // Every segment reads its start and its end from the same list of points.
  const buffers = [];
  function perPoint(name, size) {
    const array = new Float32Array(size * capacity);
    const buffer = new THREE.InstancedInterleavedBuffer(array, size, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(`${name}Start`, new THREE.InterleavedBufferAttribute(buffer, size, 0));
    geometry.setAttribute(`${name}End`, new THREE.InterleavedBufferAttribute(buffer, size, size));
    buffers.push(buffer);
    return array;
  }
  const positions = perPoint('instance', 3);
  const values = Object.fromEntries(floats.map((f) => [f, perPoint(f, 1)]));
  geometry.instanceCount = 0;

  const uniforms = {
    color: { value: new THREE.Color(color) },
    opacity: { value: opacity },
    coreHalf: { value: widthPx / 2 },
    resolution: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertexShader(floats),
    fragmentShader: fragmentShader(floats, shade),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = asOverlay(new THREE.Mesh(geometry, material));
  mesh.frustumCulled = false;
  // The width is in screen points, so it follows the size and sharpness of the picture.
  const viewport = new THREE.Vector4();
  mesh.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport);
    uniforms.resolution.value.set(viewport.z, viewport.w);
    uniforms.coreHalf.value = (widthPx * renderer.getPixelRatio()) / 2;
  };

  return {
    mesh,
    positions,
    values,
    /** Draws the first `count` points as written. */
    commit(count) {
      geometry.instanceCount = Math.max(0, count - 1);
      if (count === 0) return;
      // Only the points in use go to the graphics chip: a flight path keeps room for many more.
      for (const b of buffers) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, b.stride * count);
        b.needsUpdate = true;
      }
    },
    setOpacity(value) {
      uniforms.opacity.value = value;
    },
  };
}
