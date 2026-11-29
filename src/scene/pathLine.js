import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float ahead; // days from now; positive is still to come
varying float vAhead;
void main() {
  vAhead = ahead;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float opacity;
varying float vAhead;
void main() {
  #include <logdepthbuf_fragment>
  // The part already flown is bright, the part to come faint.
  gl_FragColor = vec4(color, opacity * (vAhead > 0.0 ? 0.28 : 1.0));
}
`;

/**
 * A flight path: a line through points given in km (doubles), redrawn every
 * frame relative to the floating origin so it stays exact at any zoom.
 */
export function createPathLine({ color, capacity }) {
  const positions = new Float32Array(3 * capacity);
  const ahead = new Float32Array(capacity);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('ahead', new THREE.BufferAttribute(ahead, 1).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 0.8 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const line = new THREE.Line(geometry, material);
  line.name = 'path';
  line.frustumCulled = false;

  let count = 0;
  return {
    line,
    /** Starts a new frame's worth of points. */
    begin() {
      count = 0;
    },
    /** Adds a point: scene-frame km, the floating origin in km, and its time relative to now. */
    push(pKm, originKm, aheadDays) {
      if (count >= capacity) return;
      positions[3 * count] = (pKm[0] - originKm[0]) / KM_PER_UNIT;
      positions[3 * count + 1] = (pKm[1] - originKm[1]) / KM_PER_UNIT;
      positions[3 * count + 2] = (pKm[2] - originKm[2]) / KM_PER_UNIT;
      ahead[count] = aheadDays;
      count++;
    },
    end() {
      geometry.setDrawRange(0, count);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.ahead.needsUpdate = true;
    },
  };
}
