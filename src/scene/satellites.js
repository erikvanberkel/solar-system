import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';
import { EARTH_RADIUS_KM } from '../astro/satellites.js';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 tint;
attribute float shell;
uniform vec4 shellOn;       // 1 = shown, per shell
uniform vec3 sunDir;        // unit vector to the Sun, in the layer's local frame
uniform float earthRadius;  // km, like the positions
uniform float sizeAtUnit;   // dot diameter in px at one scene unit from the camera
uniform float minSize;
uniform float maxSize;
uniform float pixelScale;
uniform float shadowLevel;
varying vec3 vColor;
varying float vAlpha;
void main() {
  // Earth's shadow, taken as a cylinder with a slightly soft edge.
  float along = dot(position, sunDir);
  float off = length(position - along * sunDir);
  float shadow = (1.0 - smoothstep(earthRadius * 0.985, earthRadius * 1.015, off)) * step(along, 0.0);
  vColor = tint * mix(1.0, shadowLevel, shadow);

  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float ideal = sizeAtUnit / max(-mv.z, 1e-6);
  float size = clamp(ideal, minSize, maxSize);
  // Dots never shrink below minSize; from far away they fade instead, so the
  // swarm thins into a haze rather than piling up into a solid white ball.
  float r = min(ideal / minSize, 1.0);
  vAlpha = r * r;
  gl_PointSize = size * pixelScale;
  #include <logdepthbuf_vertex>
  // A switched-off shell is moved outside the view volume.
  float on = dot(shellOn, vec4(equal(vec4(shell), vec4(0.0, 1.0, 2.0, 3.0))));
  if (on < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float opacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // A bright core inside a soft dark rim: the rim vanishes against space and
  // keeps the dot readable over sunlit cloud. Premultiplied alpha.
  float core = 1.0 - smoothstep(0.42, 0.62, d);
  // The rim goes first with distance, or thousands of them would smudge the planet's edge.
  float rim = (1.0 - smoothstep(0.62, 1.0, d)) * 0.6 * vAlpha * vAlpha;
  float fade = vAlpha * opacity;
  gl_FragColor = vec4(vColor * core * fade, max(core, rim) * fade);
}
`;

/**
 * A swarm of satellites drawn as glowing dots around a planet. Positions are
 * geocentric km in the layer's local frame; the caller places and orients the
 * layer and refills `positions` every frame.
 */
export function createSatelliteLayer({ count, shell, colors }) {
  const positions = new Float32Array(3 * count);
  const tints = new Float32Array(3 * count);
  const palette = colors.map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) palette[shell[i]].toArray(tints, 3 * i);

  const geometry = new THREE.BufferGeometry();
  const positionAttr = new THREE.BufferAttribute(positions, 3);
  positionAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttr);
  geometry.setAttribute('tint', new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute('shell', new THREE.BufferAttribute(Float32Array.from(shell), 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      shellOn: { value: new THREE.Vector4(1, 1, 1, 1) },
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      earthRadius: { value: EARTH_RADIUS_KM },
      sizeAtUnit: { value: 70 },
      minSize: { value: 2.6 },
      maxSize: { value: 8 },
      pixelScale: { value: 1 },
      shadowLevel: { value: 0.22 },
      opacity: { value: 1 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'satellites';
  points.frustumCulled = false; // the positions change every frame
  points.scale.setScalar(1 / KM_PER_UNIT);
  points.renderOrder = 3; // after clouds and atmosphere

  const inverse = new THREE.Quaternion();
  return {
    points,
    positions,
    uniforms: material.uniforms,
    /** Shows or hides one shell (up to four shells). */
    setShellVisible(index, on) {
      material.uniforms.shellOn.value.setComponent(index, on ? 1 : 0);
    },
    /** Call after writing new positions. */
    commit() {
      positionAttr.needsUpdate = true;
    },
    /** frame: { centerUnits, sunPosUnits, viewportHeightPx, pixelRatio }. Returns the local Sun direction. */
    place({ centerUnits, sunPosUnits, viewportHeightPx, pixelRatio }) {
      points.position.copy(centerUnits);
      const sunDir = material.uniforms.sunDir.value;
      sunDir.copy(sunPosUnits).sub(centerUnits).normalize().applyQuaternion(inverse.copy(points.quaternion).invert());
      material.uniforms.pixelScale.value = pixelRatio * (viewportHeightPx / 1080);
      return sunDir;
    },
  };
}
