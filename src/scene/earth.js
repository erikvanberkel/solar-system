import * as THREE from 'three';
import { createPlanetView } from './planet.js';
import { addShaderPatch } from './atmosphere.js';
import { KM_PER_UNIT } from './units.js';
import { J2000_JD } from '../astro/time.js';

const CLOUD_DRIFT_DAYS = 40; // clouds turn once per 40 sim days relative to the ground
const CLOUD_LIFT = 1.006; // the cloud layer's radius, in Earth radii (drawn some four times too high)
const CLOUD_HEIGHT = (CLOUD_LIFT - 1).toFixed(4);
const CLOUD_SHADOW = '0.55'; // share of the sunlight a full cloud keeps off the ground
const GLINT = '0.6'; // the Sun's glint off the sea, as a share of a mirror-smooth sea's
const GLINT_LIMB = '0.45'; // cosine of the angle off straight-down within which the glint shows in full
const GLINT_MAX = '0.4'; // the brightest the glint gets, as a share of white
const CLOUD_VEIL = '0.8'; // share of the city lights a full cloud hides
// Sunlight reddens as the Sun sinks: `height` is the sine of its height above the horizon.
const LOW_SUN_GLSL = 'mix(vec3(1.0, 0.45, 0.2), vec3(1.0), smoothstep(-0.05, 0.3, height))';

/**
 * Earth: day map, terrain normals, glinting oceans, city lights at night, and clouds
 * that shade the ground and veil the lights. The light reddens toward the edge of night.
 */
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
    cloudMap: { value: store.get(t.clouds.lo) },
    cloudShift: { value: 0 }, // how far the clouds have drifted east over the ground, in turns
    nightStrength: { value: 1.6 },
    sunDirViewEarth: { value: new THREE.Vector3(1, 0, 0) },
    sunDirGlobe: { value: new THREE.Vector3(1, 0, 0) }, // in the globe's own frame
  };
  addShaderPatch(material, 'earth', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlobeDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlobeDir = normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D specMap;
        uniform sampler2D nightMap;
        uniform sampler2D cloudMap;
        uniform float cloudShift;
        uniform float nightStrength;
        uniform vec3 sunDirViewEarth;
        uniform vec3 sunDirGlobe;
        varying vec3 vGlobeDir;
        float cloudAt(vec2 uv) { return texture2D(cloudMap, vec2(uv.x - cloudShift, uv.y)).r; }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, 0.42, texture2D(specMap, vMapUv).r);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float nd = dot(normalize(vNormal), sunDirViewEarth);
          vec3 city = texture2D(nightMap, vMapUv).rgb;
          float clear = 1.0 - ${CLOUD_VEIL} * cloudAt(vMapUv);
          totalEmissiveRadiance += city * vec3(1.0, 0.85, 0.62) * nightStrength * clear * (1.0 - smoothstep(-0.15, 0.05, nd));
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        {
          vec3 up = normalize(vGlobeDir);
          float height = dot(up, sunDirGlobe);   // sine of the Sun's height above the horizon
          // The cloud that stands between this ground and the Sun lies a little way toward the Sun.
          vec3 toward = (sunDirGlobe - up * height) * (${CLOUD_HEIGHT} / max(height, 0.15));
          float sinColat = max(length(up.xz), 1e-3);
          vec3 east = vec3(up.z, 0.0, -up.x) / sinColat;
          vec3 north = cross(up, east);
          vec2 shadowUv = vMapUv + vec2(dot(toward, east) / (2.0 * PI * sinColat), dot(toward, north) / PI);
          float shadow = 1.0 - ${CLOUD_SHADOW} * cloudAt(shadowUv);
          vec3 sunColour = ${LOW_SUN_GLSL};
          reflectedLight.directDiffuse *= shadow * sunColour;
          // No glint off the sea through a cloud, and little from a Sun low over the water:
          // a smooth globe would throw a glare far across the edge of night.
          float glint = ${GLINT} * smoothstep(0.0, 0.3, height) * (1.0 - smoothstep(0.0, 0.6, cloudAt(vMapUv)));
          // Nor from water seen edge-on at the limb, where a smooth sea would mirror the Sun whole:
          // the real one is ruffled, and seen through a long slant of air.
          float facing = dot(normalize(vNormal), normalize(vViewPosition));
          glint *= smoothstep(0.0, ${GLINT_LIMB}, facing);
          reflectedLight.directSpecular = min(reflectedLight.directSpecular * sunColour * glint, vec3(${GLINT_MAX}));
        }`,
      );
  });

  const view = createPlanetView(body, store, { material });

  const cloudMaterial = new THREE.MeshStandardMaterial({
    alphaMap: store.get(t.clouds.lo),
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
  });
  addShaderPatch(cloudMaterial, 'earthClouds', (shader) => {
    shader.uniforms.sunDirViewEarth = uniforms.sunDirViewEarth;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sunDirViewEarth;')
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        {
          float height = dot(normalize(vNormal), sunDirViewEarth);
          reflectedLight.directDiffuse *= ${LOW_SUN_GLSL};
        }`,
      );
  });
  const cloudRadius = (body.equatorialRadiusKm / KM_PER_UNIT) * CLOUD_LIFT;
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(cloudRadius, 128, 64), cloudMaterial);
  clouds.scale.y = view.mesh.scale.y;
  clouds.renderOrder = 1;
  view.spin.add(clouds);
  view.clouds = clouds;
  view.cloudMaterial = cloudMaterial;
  view.uniforms = uniforms;
  view.slots.push({ set: t.night, apply: (tex) => { uniforms.nightMap.value = tex; } });
  view.slots.push({ set: t.clouds, apply: (tex) => { cloudMaterial.alphaMap = tex; uniforms.cloudMap.value = tex; } });

  view.extras.push((frame, { sunWorld, sunDir }) => {
    uniforms.sunDirViewEarth.value.copy(sunDir).transformDirection(frame.camera.matrixWorldInverse);
    const drift = ((frame.jd - J2000_JD) / CLOUD_DRIFT_DAYS) % 1;
    clouds.rotation.y = drift * 2 * Math.PI;
    uniforms.cloudShift.value = drift;
    view.mesh.worldToLocal(uniforms.sunDirGlobe.value.copy(sunWorld)).normalize();
  });
  return view;
}
