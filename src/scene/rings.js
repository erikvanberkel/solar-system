import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';
import { addShaderPatch } from './atmosphere.js';

const RING_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

// All in the planet's spin frame: ring plane y = 0, pole +Y.
const RING_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D ringMap;
uniform float inner;
uniform float outer;
uniform float planetRadius;
uniform float flattening;
uniform vec3 sunDirLocal;
uniform vec3 camLocal;
uniform float lightScale;
varying vec3 vPos;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vPos.xz);
  float u = (r - inner) / (outer - inner);
  if (u < 0.0 || u > 1.0) discard;
  vec4 c = texture2D(ringMap, vec2(u, 0.5));
  if (c.a < 0.004) discard;

  // Planet shadow: does the ray toward the Sun pass through the (oblate) globe?
  vec3 P = vec3(vPos.x, vPos.y / flattening, vPos.z);
  vec3 L = normalize(vec3(sunDirLocal.x, sunDirLocal.y / flattening, sunDirLocal.z));
  float t = -dot(P, L);
  float d = length(P + L * max(t, 0.0));
  float lit = t > 0.0 ? smoothstep(planetRadius * 0.985, planetRadius * 1.015, d) : 1.0;

  // The face turned away from the Sun only gets light filtering through the ring.
  bool sameSide = sunDirLocal.y * camLocal.y > 0.0;
  float face = sameSide ? 1.0 : mix(0.25, 0.6, 1.0 - c.a);
  // Light grazing the ring plane lights it less.
  float elev = mix(0.35, 1.0, smoothstep(0.0, 0.25, abs(sunDirLocal.y)));

  vec3 col = c.rgb * (0.04 + 0.96 * lit) * face * elev * lightScale;
  gl_FragColor = vec4(col, c.a);
}
`;

/** Saturn's rings, lit from both sides, with the planet's shadow across them. */
export function createRings(body, store) {
  const inner = body.rings.innerKm / KM_PER_UNIT;
  const outer = body.rings.outerKm / KM_PER_UNIT;
  const geometry = new THREE.RingGeometry(inner, outer, 256, 1);
  geometry.rotateX(-Math.PI / 2); // into the equatorial plane (normal +Y)

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ringMap: { value: store.get(body.rings.texture.lo) },
      inner: { value: inner },
      outer: { value: outer },
      planetRadius: { value: body.equatorialRadiusKm / KM_PER_UNIT },
      flattening: { value: body.polarRadiusKm / body.equatorialRadiusKm },
      sunDirLocal: { value: new THREE.Vector3(1, 0, 0) },
      camLocal: { value: new THREE.Vector3(0, 1, 0) },
      lightScale: { value: 1.15 },
    },
    vertexShader: RING_VERTEX,
    fragmentShader: RING_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;

  return {
    mesh,
    material,
    update(sunDirLocal, camLocal) {
      material.uniforms.sunDirLocal.value.copy(sunDirLocal);
      material.uniforms.camLocal.value.copy(camLocal);
    },
  };
}

/**
 * Shadow of the rings on the planet's globe. `ringMap` is the rings' own uniform,
 * so the shadow follows their texture. Update `ringSunDir` (spin frame) every frame.
 */
export function applyRingShadow(material, { innerUnits, outerUnits, ringMap, flattening }) {
  const uniforms = {
    ringMap,
    ringInner: { value: innerUnits },
    ringOuter: { value: outerUnits },
    ringFlattening: { value: flattening },
    ringSunDir: { value: new THREE.Vector3(1, 0, 0) },
  };
  addShaderPatch(material, 'ringShadow', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float ringFlattening;\nvarying vec3 vRingPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRingPos = position * vec3(1.0, ringFlattening, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D ringMap;
        uniform float ringInner;
        uniform float ringOuter;
        uniform vec3 ringSunDir;
        varying vec3 vRingPos;
        float ringShadow() {
          if (abs(ringSunDir.y) < 1e-4) return 1.0;
          float t = -vRingPos.y / ringSunDir.y;
          if (t <= 0.0) return 1.0;
          vec3 q = vRingPos + ringSunDir * t;
          float u = (length(q.xz) - ringInner) / (ringOuter - ringInner);
          if (u < 0.0 || u > 1.0) return 1.0;
          return 1.0 - 0.9 * texture2D(ringMap, vec2(u, 0.5)).a;
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float rs = ringShadow();
          reflectedLight.directDiffuse *= rs;
          reflectedLight.directSpecular *= rs;
        }`,
      );
  });
  return uniforms;
}
