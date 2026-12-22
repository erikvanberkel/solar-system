import * as THREE from 'three';
import { BODY_BY_ID } from '../data/bodies.js';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 tint;
attribute float px;
uniform float ratio;
varying vec3 vTint;
void main() {
  vTint = tint;
  gl_PointSize = px * ratio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;
const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vTint;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(2.0 * gl_PointCoord - 1.0);
  gl_FragColor = vec4(vTint * (exp(-9.0 * d * d) + 0.1 * (1.0 - smoothstep(0.2, 1.0, d))), 1.0);
}
`;

/** Bodies as points of light, for views from so far off that their globes are smaller than a pixel: `sizes` is [id, width in points] each. */
export function createPlanetDots(scene, sizes) {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(3 * sizes.length), 3);
  geometry.setAttribute('position', position);
  const tints = sizes.flatMap(([id]) => new THREE.Color(BODY_BY_ID[id].color).lerp(new THREE.Color(1, 1, 1), 0.25).multiplyScalar(2.4).toArray());
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
  geometry.setAttribute('px', new THREE.Float32BufferAttribute(sizes.map(([, px]) => px), 1));
  const uniforms = { ratio: { value: 1 } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 5;
  points.onBeforeRender = (renderer) => { uniforms.ratio.value = renderer.getPixelRatio(); };
  scene.add(points);
  return {
    show(on) {
      points.visible = on;
    },
    /** Puts them where the bodies' `views` are. */
    place(views) {
      sizes.forEach(([id], i) => views.get(id).group.position.toArray(position.array, 3 * i));
      position.needsUpdate = true;
    },
  };
}
