import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float ahead; // days from now; positive is still to come
attribute float shown; // 0 on the two ends of a break in the line
varying float vAhead;
varying float vShown;
void main() {
  vAhead = ahead;
  vShown = shown;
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
varying float vShown;
void main() {
  if (vShown < 0.5) discard;
  #include <logdepthbuf_fragment>
  // The part already flown is bright, the part to come faint.
  gl_FragColor = vec4(color, opacity * (vAhead > 0.0 ? 0.28 : 1.0));
}
`;

/**
 * A flight path: a line through points given in km (doubles), redrawn every
 * frame relative to the floating origin so it stays exact at any zoom. It can
 * have breaks (see gap): each takes two extra points of the capacity.
 */
export function createPathLine({ color, capacity }) {
  const positions = new Float32Array(3 * capacity);
  const ahead = new Float32Array(capacity);
  const shown = new Float32Array(capacity);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('ahead', new THREE.BufferAttribute(ahead, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('shown', new THREE.BufferAttribute(shown, 1).setUsage(THREE.DynamicDrawUsage));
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
  let broken = false;
  function put(x, y, z, aheadDays, on) {
    positions[3 * count] = x;
    positions[3 * count + 1] = y;
    positions[3 * count + 2] = z;
    ahead[count] = aheadDays;
    shown[count] = on;
    count++;
  }
  return {
    line,
    /** Starts a new frame's worth of points. */
    begin() {
      count = 0;
      broken = false;
    },
    /** Leaves a break in the line before the next point. */
    gap() {
      broken = count > 0;
    },
    /** Adds a point: scene-frame km, the floating origin in km, and its time relative to now. */
    push(pKm, originKm, aheadDays) {
      if (count + (broken ? 3 : 1) > capacity) return;
      const x = (pKm[0] - originKm[0]) / KM_PER_UNIT;
      const y = (pKm[1] - originKm[1]) / KM_PER_UNIT;
      const z = (pKm[2] - originKm[2]) / KM_PER_UNIT;
      if (broken) {
        // The last point again and this one, both unshown: the segment between them is not drawn.
        const k = 3 * (count - 1);
        put(positions[k], positions[k + 1], positions[k + 2], ahead[count - 1], 0);
        put(x, y, z, aheadDays, 0);
        broken = false;
      }
      put(x, y, z, aheadDays, 1);
    },
    end() {
      geometry.setDrawRange(0, count);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.ahead.needsUpdate = true;
      geometry.attributes.shown.needsUpdate = true;
    },
  };
}
