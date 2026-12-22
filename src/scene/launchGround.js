import * as THREE from 'three';
import { AIR_GLSL } from './launchSky.js';
import { LAUNCH_GROUND, LAUNCH_SITE, fromSiteKm } from '../astro/launchSite.js';

const AROUND = 128;
const RINGS = 96;
const NEAR_DEG = 0.0002; // the first ring, some 20 m out
const FAR_DEG = 10;

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec2 place;
varying vec2 vPlace;
varying vec3 vWorld;
void main() {
  vPlace = place;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D region;
uniform sampler2D cape;
uniform sampler2D pad;
uniform vec4 regionBox;   // half its height and width in degrees, for each picture
uniform vec4 capeBox;
uniform vec4 padBox;
uniform float heightKm;
uniform vec3 toSun;
varying vec2 vPlace;      // degrees east and north of the pad
varying vec3 vWorld;
${AIR_GLSL}
float edge(vec2 at, float soft) { vec2 a = smoothstep(vec2(1.0), vec2(1.0 - soft), abs(at)); return a.x * a.y; }
vec2 uvOf(vec2 at) { return at * 0.5 + 0.5; }
void main() {
  #include <logdepthbuf_fragment>
  vec2 r = vPlace / regionBox.xy, c = vPlace / capeBox.xy, p = vPlace / padBox.xy;
  // The satellite sees through more air than the aeroplane: a little darker and less blue to match.
  vec3 col = max(texture2D(region, uvOf(r)).rgb - vec3(0.004, 0.006, 0.012), 0.0) * vec3(1.15, 1.1, 0.95);
  vec3 capeCol = texture2D(cape, uvOf(c)).rgb;
  vec3 padCol = texture2D(pad, uvOf(p)).rgb;
  col = mix(col, capeCol, edge(c, 0.45));
  col = mix(col, padCol, edge(p, 0.15));
  col *= 1.15;
  // Through the air between here and the camera.
  float away = distance(cameraPosition, vWorld) * 1000.0;
  float h = max(heightKm, 0.002);
  float air = away * (1.0 - exp(-h / 8.0)) / h;
  vec3 left = throughAir(air);
  float toward = max(dot(normalize(vWorld - cameraPosition), toSun), 0.0);
  gl_FragColor = vec4(col * left + AIR_LIGHT * (0.72 + 0.28 * toward * toward) * (1.0 - left), edge(r, 0.12));
}
`;

const half = ({ bounds }) => new THREE.Vector4((bounds.east - bounds.west) / 2, (bounds.north - bounds.south) / 2, 0, 0);

/**
 * The ground round the launch site, laid over the globe: rings of points out to
 * ten degrees, closer together near the pad, showing the three pictures of it
 * (see LAUNCH_GROUND). Its axes are the site's, in km.
 */
export function createLaunchGround(textures) {
  const positions = [], places = [], index = [];
  for (let i = 0; i <= RINGS; i++) {
    const deg = i === 0 ? 0 : NEAR_DEG * (FAR_DEG * 1.41 / NEAR_DEG) ** ((i - 1) / (RINGS - 1));
    for (let k = 0; k <= AROUND; k++) {
      const a = (2 * Math.PI * k) / AROUND;
      // Out to a square, as the pictures are.
      const box = Math.min(1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), Math.max(1, FAR_DEG / deg));
      const reach = Math.min(deg, FAR_DEG * box);
      const east = reach * Math.cos(a), north = reach * Math.sin(a);
      // Far out the points stand far apart, and the ground between them would sink below the globe's.
      positions.push(...fromSiteKm(LAUNCH_SITE.lat + north, LAUNCH_SITE.lon + east, Math.min(0.4, 0.05 * deg)));
      places.push(east, north);
    }
  }
  const row = AROUND + 1;
  for (let i = 0; i < RINGS; i++) {
    for (let k = 0; k < AROUND; k++) index.push(i * row + k, (i + 1) * row + k, i * row + k + 1, i * row + k + 1, (i + 1) * row + k, (i + 1) * row + k + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('place', new THREE.Float32BufferAttribute(places, 2));
  geometry.setIndex(index);
  const uniforms = {
    region: { value: textures.region }, cape: { value: textures.cape }, pad: { value: textures.pad },
    regionBox: { value: half(LAUNCH_GROUND.region) }, capeBox: { value: half(LAUNCH_GROUND.cape) }, padBox: { value: half(LAUNCH_GROUND.pad) },
    heightKm: { value: 0 }, toSun: { value: new THREE.Vector3(1, 0, 0) },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -5; // over the globe, under the smoke
  return {
    mesh,
    update({ heightKm, toSun }) {
      uniforms.heightKm.value = heightKm;
      uniforms.toSun.value.copy(toSun);
    },
  };
}
