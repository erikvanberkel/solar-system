import * as THREE from 'three';
import { AIR_GLSL, daylight } from './launchSky.js';
import { gridTriangles } from '../astro/craterGround.js';

const AROUND = 128;
const RINGS = 96;
const NEAR_DEG = 0.0002; // the first ring, some 20 m out
/** Where a picture lies, in degrees: its middle east and north of the site, and half its width and height. */
const boxOf = ({ bounds: b }, site) => new THREE.Vector4(
  (b.east + b.west) / 2 - site.lon, (b.north + b.south) / 2 - site.lat, (b.east - b.west) / 2, (b.north - b.south) / 2,
);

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
uniform sampler2D around;
uniform sampler2D near;
uniform vec4 regionBox;   // for each picture, in degrees: its middle from the site, and half its width and height
uniform vec4 aroundBox;
uniform vec4 nearBox;
uniform float heightKm;
uniform vec3 toSun;
uniform vec3 daylight;
varying vec2 vPlace;      // degrees east and north of the site
varying vec3 vWorld;
${AIR_GLSL}
float edge(vec2 at, float soft) { vec2 a = smoothstep(vec2(1.0), vec2(1.0 - soft), abs(at)); return a.x * a.y; }
vec2 uvOf(vec2 at) { return at * 0.5 + 0.5; }
vec2 within(vec4 box) { return (vPlace - box.xy) / box.zw; }
void main() {
  #include <logdepthbuf_fragment>
  vec2 r = within(regionBox), a = within(aroundBox), n = within(nearBox);
  // The satellite sees through more air than the aeroplane: a little darker and less blue to match.
  vec3 col = max(texture2D(region, uvOf(r)).rgb - vec3(0.004, 0.006, 0.012), 0.0) * vec3(1.15, 1.1, 0.95);
  vec3 aroundCol = texture2D(around, uvOf(a)).rgb;
  vec3 nearCol = texture2D(near, uvOf(n)).rgb;
  col = mix(col, aroundCol, edge(a, 0.45));
  col = mix(col, nearCol, edge(n, 0.15));
  col *= 1.15 * daylight;
  // Through the air between here and the camera.
  float away = distance(cameraPosition, vWorld) * 1000.0;
  float h = max(heightKm, 0.002);
  float air = away * (1.0 - exp(-h / AIR_KM)) / h;
  vec3 left = throughAir(air);
  float toward = max(dot(normalize(vWorld - cameraPosition), toSun), 0.0);
  gl_FragColor = vec4(col * left + airGlow(1.0 - left, toward) * daylight, edge(r, 0.12));
}
`;

/**
 * The ground round a site (see createSite), laid over the globe: rings of points
 * out to the edge of its widest picture, closer together near the site, showing
 * the three pictures of it. Its axes are the site's, in km.
 */
export function createLaunchGround(site, textures) {
  const FAR_DEG = boxOf(site.ground.region, site).w;
  const positions = [], places = [];
  for (let i = 0; i <= RINGS; i++) {
    const deg = i === 0 ? 0 : NEAR_DEG * (FAR_DEG * 1.41 / NEAR_DEG) ** ((i - 1) / (RINGS - 1));
    for (let k = 0; k <= AROUND; k++) {
      const a = (2 * Math.PI * k) / AROUND;
      // Out to a square, as the pictures are.
      const box = Math.min(1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), Math.max(1, FAR_DEG / deg));
      const reach = Math.min(deg, FAR_DEG * box);
      const east = reach * Math.cos(a), north = reach * Math.sin(a);
      // Far out the points stand far apart, and the ground between them would sink below the globe's.
      positions.push(...site.fromSiteKm(site.lat + north, site.lon + east, Math.min(0.4, 0.05 * deg)));
      places.push(east, north);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('place', new THREE.Float32BufferAttribute(places, 2));
  geometry.setIndex(new THREE.BufferAttribute(gridTriangles(AROUND + 1, RINGS + 1), 1));
  const uniforms = {
    region: { value: textures.region }, around: { value: textures.around }, near: { value: textures.near },
    regionBox: { value: boxOf(site.ground.region, site) }, aroundBox: { value: boxOf(site.ground.around, site) }, nearBox: { value: boxOf(site.ground.near, site) },
    heightKm: { value: 0 }, toSun: { value: new THREE.Vector3(1, 0, 0) }, daylight: { value: new THREE.Color(1, 1, 1) },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -5; // over the globe, under the smoke
  return {
    mesh,
    /** `sunHeight` is the sine of the Sun's height over the site. */
    update({ heightKm, toSun, sunHeight }) {
      uniforms.heightKm.value = heightKm;
      uniforms.toSun.value.copy(toSun);
      daylight(uniforms.daylight.value, sunHeight);
    },
  };
}
