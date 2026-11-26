import * as THREE from 'three';
import { createPlanetView } from './planet.js';
import { addShaderPatch } from './atmosphere.js';
import { KM_PER_UNIT } from './units.js';
import { J2000_JD } from '../astro/time.js';

const CLOUD_DRIFT_DAYS = 40; // clouds turn once per 40 sim days relative to the ground

/** Earth: day map, terrain normals, glinting oceans, city lights at night, clouds. */
export function createEarthView(body, store) {
  const t = body.textures;
  const material = new THREE.MeshStandardMaterial({
    map: store.get(t.map.lo),
    normalMap: store.get(t.normal.lo),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 1,
    metalness: 0,
  });

  const uniforms = {
    specMap: { value: store.get(t.specular.lo) },
    nightMap: { value: store.get(t.night.lo) },
    nightStrength: { value: 1.6 },
    sunDirViewEarth: { value: new THREE.Vector3(1, 0, 0) },
  };
  addShaderPatch(material, 'earth', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D specMap;\nuniform sampler2D nightMap;\nuniform float nightStrength;\nuniform vec3 sunDirViewEarth;',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, 0.35, texture2D(specMap, vMapUv).r);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float nd = dot(normalize(vNormal), sunDirViewEarth);
          vec3 city = texture2D(nightMap, vMapUv).rgb;
          totalEmissiveRadiance += city * vec3(1.0, 0.85, 0.62) * nightStrength * (1.0 - smoothstep(-0.15, 0.05, nd));
        }`,
      );
  });

  const view = createPlanetView(body, store, { material });

  const cloudMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.92, 0.92, 0.92),
    alphaMap: store.get(t.clouds.lo),
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
  });
  const cloudRadius = (body.equatorialRadiusKm / KM_PER_UNIT) * 1.006;
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(cloudRadius, 128, 64), cloudMaterial);
  clouds.scale.y = view.mesh.scale.y;
  clouds.renderOrder = 1;
  view.spin.add(clouds);
  view.clouds = clouds;
  view.cloudMaterial = cloudMaterial;
  view.uniforms = uniforms;
  view.slots.push({ set: t.night, apply: (tex) => { uniforms.nightMap.value = tex; } });
  view.slots.push({ set: t.clouds, apply: (tex) => { cloudMaterial.alphaMap = tex; } });

  view.extras.push((frame, { sunDir }) => {
    uniforms.sunDirViewEarth.value.copy(sunDir).transformDirection(frame.camera.matrixWorldInverse);
    clouds.rotation.y = (((frame.jd - J2000_JD) / CLOUD_DRIFT_DAYS) % 1) * 2 * Math.PI;
  });
  return view;
}
