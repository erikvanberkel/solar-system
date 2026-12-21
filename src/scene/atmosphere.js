import * as THREE from 'three';

/**
 * Chains a shader patch onto a built-in material's onBeforeCompile and keeps
 * the program cache key unique per combination of patches (otherwise three.js
 * could reuse one patched program for a differently patched material).
 */
export function addShaderPatch(material, key, patch) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    patch(shader);
  };
  const keys = (material.userData.patchKeys ??= []);
  keys.push(key);
  material.customProgramCacheKey = () => keys.join('|');
  material.needsUpdate = true;
}

/**
 * Fresnel haze over the disc, on the lit side only. Returns the uniforms;
 * `sunDirView` (view-space direction to the Sun) must be updated every frame.
 */
export function addRimHaze(material, { color, strength }) {
  const uniforms = {
    rimColor: { value: new THREE.Color(color) },
    rimStrength: { value: strength },
    sunDirView: { value: new THREE.Vector3(1, 0, 0) },
  };
  addShaderPatch(material, 'rim', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nuniform vec3 sunDirView;',
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `{
          vec3 nGeo = normalize(vNormal);
          float fres = pow(1.0 - clamp(dot(nGeo, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          float lit = smoothstep(-0.2, 0.6, dot(nGeo, sunDirView));
          outgoingLight += rimColor * fres * lit * rimStrength;
        }
        #include <opaque_fragment>`,
      );
  });
  return uniforms;
}

const SHELL_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vPosLocal;
void main() {
  vPosLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

// Worked in the planet mesh's local space, where an oblate planet is a sphere.
const SHELL_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform vec3 twilight;
uniform float intensity;
uniform float planetRadius;
uniform float shellRadius;
uniform vec3 camLocal;
uniform vec3 sunDirLocal;
varying vec3 vPosLocal;
void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vPosLocal - camLocal);
  float along = dot(-camLocal, dir);
  vec3 closest = camLocal + dir * along;
  float h = length(closest);                       // ray's closest approach to the centre
  float H = (shellRadius - planetRadius) * 0.32;   // scale height
  float glow = exp(-max(h - planetRadius, 0.0) / H) * (1.0 - smoothstep(shellRadius * 0.985, shellRadius, h));
  vec3 n = normalize(closest);
  float lit = smoothstep(-0.35, 0.45, dot(n, sunDirLocal));
  float forward = pow(max(dot(dir, sunDirLocal), 0.0), 6.0) * 0.6;   // brighter looking toward the Sun
  // Along the edge of night the light has come the long way through the air: only where the Sun is within 6° of the horizon.
  vec3 tint = mix(twilight, color, smoothstep(-0.1, 0.1, dot(n, sunDirLocal)));
  gl_FragColor = vec4(tint * glow * (lit + forward * lit) * intensity, 1.0);
}
`;

const TWILIGHT_STRENGTH = 0.5; // the edge-of-night colour's brightness, as a share of what its colour alone would give

/**
 * Additive glow shell around a planet; add it as a child of the planet mesh.
 * `twilight`, if given, is its colour along the edge of night, drawn fainter than the day's glow.
 */
export function createAtmosphere({ radiusUnits, color, intensity, thickness, twilight = null }) {
  const shellRadius = radiusUnits * (1 + thickness);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      twilight: { value: twilight ? new THREE.Color(twilight).multiplyScalar(TWILIGHT_STRENGTH) : new THREE.Color(color) },
      intensity: { value: intensity },
      planetRadius: { value: radiusUnits },
      shellRadius: { value: shellRadius },
      camLocal: { value: new THREE.Vector3() },
      sunDirLocal: { value: new THREE.Vector3(1, 0, 0) },
    },
    vertexShader: SHELL_VERTEX,
    fragmentShader: SHELL_FRAGMENT,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(shellRadius, 96, 48), material);
  mesh.renderOrder = 2;
  const tmp = new THREE.Vector3();
  return {
    mesh,
    /** Dims the glow to a share of its strength (0 to 1): from down on the ground the sky is black. */
    setStrength(share) {
      material.uniforms.intensity.value = intensity * share;
      mesh.visible = share > 0;
    },
    /** parentMesh: the planet mesh (its local space is the shell's). */
    update(parentMesh, cameraWorld, sunWorld) {
      material.uniforms.camLocal.value.copy(parentMesh.worldToLocal(tmp.copy(cameraWorld)));
      material.uniforms.sunDirLocal.value.copy(parentMesh.worldToLocal(tmp.copy(sunWorld))).normalize();
    },
  };
}
