import * as THREE from 'three';
import { seededRandom } from '../astro/plume.js';

const ATLAS = 2; // pictures of a puff, across and down
const CELL = 256;

/** Round heads crowded together, over the plane: 1 at the middle of each, 0 in the creases between. A different crowd for each `seed`. */
function createHeads(seed) {
  const random = seededRandom(seed);
  const SIDE = 32;
  const jitter = Float32Array.from({ length: 2 * SIDE * SIDE }, random);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    let nearest = 9;
    for (let q = j - 1; q <= j + 1; q++) {
      for (let p = i - 1; p <= i + 1; p++) {
        const k = 2 * ((((q % SIDE) + SIDE) % SIDE) * SIDE + (((p % SIDE) + SIDE) % SIDE));
        nearest = Math.min(nearest, (p + jitter[k] - x) ** 2 + (q + jitter[k + 1] - y) ** 2);
      }
    }
    return Math.max(0, 1 - nearest);
  };
}

/** A few puffs of smoke, each a billowing heap: which way the surface faces (red, green) and how thick it is (blue). */
function puffTexture() {
  const size = ATLAS * CELL;
  const data = new Uint8Array(4 * size * size);
  const height = new Float32Array(CELL * CELL);
  for (let cell = 0; cell < ATLAS * ATLAS; cell++) {
    const heads = createHeads(41 + cell);
    // Heads upon heads, at ever smaller sizes.
    const billow = (x, y) => {
      let sum = 0, share = 0.56, scale = 1.7;
      for (let k = 0; k < 4; k++) {
        sum += share * heads(x * scale + 7 * k, y * scale + 3 * k);
        share *= 0.46;
        scale *= 2.1;
      }
      return sum;
    };
    const place = (i) => (2 * (i + 0.5)) / CELL - 1;
    for (let j = 0; j < CELL; j++) {
      for (let i = 0; i < CELL; i++) {
        const x = place(i), y = place(j);
        height[j * CELL + i] = Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.7 + 0.62 * billow(x + 5, y + 5) - 0.34;
      }
    }
    const h = (i, j) => height[Math.min(CELL - 1, Math.max(0, j)) * CELL + Math.min(CELL - 1, Math.max(0, i))];
    for (let j = 0; j < CELL; j++) {
      for (let i = 0; i < CELL; i++) {
        const r2 = place(i) ** 2 + place(j) ** 2;
        const nx = -(h(i + 1, j) - h(i - 1, j)) * CELL * 0.25, ny = -(h(i, j + 1) - h(i, j - 1)) * CELL * 0.25;
        const l = Math.hypot(nx, ny, 2.2);
        const p = 4 * ((Math.floor(cell / ATLAS) * CELL + j) * size + (cell % ATLAS) * CELL + i);
        data[p] = 127.5 + 127.5 * (0.62 * (nx / l) + 0.38 * place(i));
        data[p + 1] = 127.5 + 127.5 * (0.62 * (ny / l) + 0.38 * place(j));
        data[p + 2] = 255 * Math.min(1, Math.max(0, 1.7 * h(i, j) * Math.min(1, 1.6 * Math.max(0, 1 - r2))));
        data[p + 3] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 puff;     // place (m) and radius
attribute vec4 look;     // how solid, how hot, its picture (and, as the fraction, its share of the light), its turn
varying vec2 vCorner;
varying vec2 vUv;
varying vec3 vLook;
varying float vTurn;
varying float vHeight;
void main() {
  vec4 middle = modelViewMatrix * vec4(puff.xyz, 1.0);
  float scale = length(modelMatrix[1].xyz);
  vec3 corner = middle.xyz + vec3(position.xy * puff.w * scale, 0.0);
  vCorner = position.xy;
  float c = cos(look.w), s = sin(look.w);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  float cell = floor(look.z);
  vUv = (vec2(mod(cell, ${ATLAS.toFixed(1)}), floor(cell / ${ATLAS.toFixed(1)})) + 0.5 + 0.49 * q) / ${ATLAS.toFixed(1)};
  vLook = look.xyz;
  vTurn = look.w;
  // Height over the ground of this corner, in metres.
  vec3 upView = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vHeight = puff.y + dot(vec3(position.xy * puff.w, 0.0), upView);
  gl_Position = projectionMatrix * vec4(corner, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D puffs;
uniform vec3 toSunView;
uniform vec3 skyColour;
uniform float overGround;
varying vec2 vCorner;
varying vec2 vUv;
varying vec3 vLook;
varying float vTurn;
varying float vHeight;
// Low in the cloud less of the sky and the Sun gets through.
float shade(float height) { return overGround > 0.5 ? mix(0.62, 1.0, smoothstep(0.0, 45.0, height)) : 1.0; }
void main() {
  #include <logdepthbuf_fragment>
  if (dot(vCorner, vCorner) > 1.0) discard;
  vec4 t = texture2D(puffs, vUv);
  vec2 n2 = 2.0 * t.rg - 1.0;
  float c = cos(vTurn), s = sin(vTurn);
  n2 = vec2(c * n2.x + s * n2.y, -s * n2.x + c * n2.y);
  vec3 n = normalize(vec3(n2, sqrt(max(0.05, 1.0 - dot(n2, n2)))));
  float sun = dot(n, toSunView);
  float lit = smoothstep(-0.75, 1.0, sun);
  // The heads of the billows catch the light, the creases between them keep to themselves.
  float open = mix(0.55, 1.0, smoothstep(0.15, 0.95, t.b));
  vec3 col = (vec3(1.0, 0.94, 0.86) * 0.78 * lit + skyColour * (0.42 + 0.2 * n.y)) * open * shade(vHeight) * mix(0.62, 1.18, fract(vLook.z));
  // Young smoke is still aglow with the flame inside it.
  col = mix(col, vec3(7.0, 3.6, 1.2), vLook.y * vLook.y) + vec3(1.0, 0.42, 0.12) * vLook.y;
  float alpha = vLook.x * smoothstep(0.0, 0.9, t.b);
  if (overGround > 0.5) alpha *= smoothstep(-1.0, 7.0, vHeight);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Up to `count` puffs of smoke, lit by the Sun. Each frame `write(put)` is
 * called to say where they are: put(x, y, z, radius, solid, hot, picture, turn, light)
 * in metres; `light` is how much of the Sun its place in the cloud gives it, 0 to 1. They are drawn from the farthest to the nearest.
 */
export function createSmoke(count) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const puff = new THREE.InstancedBufferAttribute(new Float32Array(4 * count), 4).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(4 * count), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('puff', puff);
  geometry.setAttribute('look', look);
  const uniforms = {
    puffs: { value: puffTexture() }, toSunView: { value: new THREE.Vector3(1, 0, 0) },
    skyColour: { value: new THREE.Color(0.42, 0.52, 0.66) }, overGround: { value: 1 },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const list = [];
  return {
    mesh,
    /** `eye` is the camera's place in the smoke's own axes, metres; `toSun` a unit vector in the scene. */
    update({ write, eye, camera, toSun, overGround }) {
      list.length = 0;
      write((x, y, z, radius, solid, hot, picture, turn, light) => {
        if (list.length < count && solid > 0.004) list.push({ v: [x, y, z, radius, solid, hot, picture + 0.98 * light, turn], d: (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 });
      });
      list.sort((a, b) => b.d - a.d);
      list.forEach(({ v }, i) => {
        puff.array.set(v.slice(0, 4), 4 * i);
        look.array.set(v.slice(4), 4 * i);
      });
      puff.needsUpdate = look.needsUpdate = true;
      geometry.instanceCount = list.length;
      uniforms.toSunView.value.copy(toSun).transformDirection(camera.matrixWorldInverse);
      uniforms.overGround.value = overGround ? 1 : 0;
    },
  };
}
