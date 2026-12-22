import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { asOverlay } from './overlay.js';

/** Colours of the route's parts, shared with the card's key. */
export const ROUTE_COLORS = {
  radio: '#7fdcff',
  laser: '#ff5a4e',
  fibre: '#ffd84d',
  station: '#b6f36a',
  end: '#ffffff',
};

const LEG_COLOR = { up: 'radio', down: 'radio', laser: 'laser', fibre: 'fibre' };
const MAX_SEGMENTS = 256;
const MAX_ROUTE_SATS = 64;
const SIZES = { station: 5, end: 9, sat: 6, pulse: 16 }; // px at 1080 lines
const LINE_WIDTH = 2.5; // px at 1080 lines

// Lines a few pixels wide: each segment is a quad turned to face the screen.
const LINE_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 segStart;
attribute vec3 segEnd;
attribute vec2 corner; // x: 0 at the start, 1 at the end; y: −1 or +1 across
attribute vec3 tint;
uniform vec2 halfViewport; // drawing-buffer pixels
uniform float width;
varying vec3 vColor;
void main() {
  vColor = tint;
  vec4 a = projectionMatrix * modelViewMatrix * vec4(segStart, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(segEnd, 1.0);
  vec2 along = b.xy / b.w * halfViewport - a.xy / a.w * halfViewport;
  vec2 dir = length(along) > 1e-6 ? normalize(along) : vec2(1.0, 0.0);
  vec4 p = corner.x < 0.5 ? a : b;
  p.xy += vec2(-dir.y, dir.x) * corner.y * 0.5 * width / halfViewport * p.w;
  gl_Position = p;
  #include <logdepthbuf_vertex>
}
`;

const LINE_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float opacity;
varying vec3 vColor;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vColor, opacity);
}
`;

/** Line segments drawn `width` pixels wide whatever the distance. */
function createWideLines(capacity) {
  const start = new Float32Array(12 * capacity);
  const end = new Float32Array(12 * capacity);
  const tints = new Float32Array(12 * capacity);
  const corners = new Float32Array(8 * capacity);
  const index = new Uint32Array(6 * capacity);
  for (let s = 0; s < capacity; s++) {
    corners.set([0, -1, 0, 1, 1, -1, 1, 1], 8 * s);
    const v = 4 * s;
    index.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], 6 * s);
  }
  const geometry = new THREE.BufferGeometry();
  const dynamic = (array) => new THREE.BufferAttribute(array, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', dynamic(start)); // three wants one; the shader uses segStart
  geometry.setAttribute('segStart', geometry.attributes.position);
  geometry.setAttribute('segEnd', dynamic(end));
  geometry.setAttribute('tint', dynamic(tints));
  geometry.setAttribute('corner', new THREE.BufferAttribute(corners, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { halfViewport: { value: new THREE.Vector2(960, 540) }, width: { value: LINE_WIDTH }, opacity: { value: 0.95 } },
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  let n = 0;
  return {
    mesh,
    uniforms: material.uniforms,
    begin() {
      n = 0;
    },
    add(a, b, color) {
      if (n >= capacity) return;
      for (let k = 0; k < 4; k++) {
        start.set(a, 12 * n + 3 * k);
        end.set(b, 12 * n + 3 * k);
        color.toArray(tints, 12 * n + 3 * k);
      }
      n++;
    },
    end() {
      geometry.setDrawRange(0, 6 * n);
      for (const name of ['segStart', 'segEnd', 'tint']) geometry.attributes[name].needsUpdate = true;
    },
  };
}

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 tint;
attribute float size;
uniform float pixelScale;
varying vec3 vColor;
void main() {
  vColor = tint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * pixelScale;
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float glow;
uniform float square;
varying vec3 vColor;
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = abs(gl_PointCoord - 0.5) * 2.0;
  float d = square > 0.5 ? max(c.x, c.y) : length(c);
  float core = 1.0 - smoothstep(0.45, 0.7, d);
  float halo = (1.0 - smoothstep(0.0, 1.0, d)) * glow;
  float a = max(core, halo);
  gl_FragColor = vec4(vColor * (core + halo * 1.5), a);
}
`;

/** A set of round markers with their own colour and size, drawn at a fixed size on screen. */
function createMarkers(capacity, { glow = 0, square = false, renderOrder = 4 } = {}) {
  const positions = new Float32Array(3 * capacity);
  const tints = new Float32Array(3 * capacity);
  const sizes = new Float32Array(capacity);
  const geometry = new THREE.BufferGeometry();
  const attr = (array, n) => new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attr(positions, 3));
  geometry.setAttribute('tint', attr(tints, 3));
  geometry.setAttribute('size', attr(sizes, 1));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { pixelScale: { value: 1 }, glow: { value: glow }, square: { value: square ? 1 : 0 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: glow > 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = renderOrder;
  const colors = new Map(); // each colour read from its hex string once, not for every marker every frame
  const colorOf = (hex) => {
    if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex));
    return colors.get(hex);
  };
  return {
    points,
    uniforms: material.uniforms,
    set(i, p, hex, size) {
      positions[3 * i] = p[0];
      positions[3 * i + 1] = p[1];
      positions[3 * i + 2] = p[2];
      colorOf(hex).toArray(tints, 3 * i);
      sizes[i] = size;
    },
    /** Shows the first n markers. */
    commit(n) {
      geometry.setDrawRange(0, n);
      for (const name of ['position', 'tint', 'size']) geometry.attributes[name].needsUpdate = true;
    },
  };
}

function createLabel() {
  const el = document.createElement('div');
  el.className = 'label route-end';
  el.style.setProperty('--c', ROUTE_COLORS.end);
  el.innerHTML = '<span class="name"></span>';
  const obj = new CSS2DObject(el);
  obj.center.set(0, 0.5);
  return obj;
}

/**
 * A signal's route over Earth: ground stations, the two ends of the trip, the
 * route's legs and a pulse travelling along them. All positions are km in the
 * satellite layer's frame; the caller copies that layer's transform onto `group`.
 * All of it is an overlay (see overlay.js): the cinematic view leaves it out.
 */
export function createSignalRouteView({ stationCount }) {
  const group = new THREE.Group();
  group.name = 'signal-route';
  group.visible = false;

  const stations = createMarkers(stationCount, { square: true });
  const ends = createMarkers(2);
  const sats = createMarkers(MAX_ROUTE_SATS);
  const pulse = createMarkers(1, { glow: 1, renderOrder: 5 });

  const lines = createWideLines(MAX_SEGMENTS);

  const labels = [createLabel(), createLabel()];
  group.add(stations.points, lines.mesh, sats.points, ends.points, pulse.points, ...labels);
  asOverlay(group);

  const legColors = Object.fromEntries(Object.entries(LEG_COLOR).map(([k, c]) => [k, new THREE.Color(ROUTE_COLORS[c])]));
  const endKm = [[0, 0, 0], [0, 0, 0]];
  const local = new THREE.Vector3();

  return {
    group,

    setVisible(on) {
      group.visible = on;
    },

    /** Sizes follow the viewport, like the satellite dots. */
    setViewport(widthPx, heightPx, pixelRatio) {
      const scale = pixelRatio * (heightPx / 1080);
      for (const m of [stations, ends, sats, pulse]) m.uniforms.pixelScale.value = scale;
      lines.uniforms.halfViewport.value.set((widthPx * pixelRatio) / 2, (heightPx * pixelRatio) / 2);
      lines.uniforms.width.value = LINE_WIDTH * scale;
    },

    /** positionsKm: 3 numbers per station. */
    setStations(positionsKm) {
      const n = Math.min(stationCount, positionsKm.length / 3);
      for (let i = 0; i < n; i++) {
        stations.set(i, [positionsKm[3 * i], positionsKm[3 * i + 1], positionsKm[3 * i + 2]], ROUTE_COLORS.station, SIZES.station);
      }
      stations.commit(n);
    },

    setEndpoints(startKm, destKm, startName, destName) {
      [startKm, destKm].forEach((p, i) => {
        ends.set(i, p, ROUTE_COLORS.end, SIZES.end);
        endKm[i] = p;
        labels[i].position.set(p[0], p[1], p[2]);
      });
      ends.commit(2);
      [startName, destName].forEach((name, i) => {
        const el = labels[i].element.firstChild;
        if (el.textContent !== name) el.textContent = name;
      });
    },

    /** Legs from routeLegs, or null to clear the route. */
    setRoute(legs) {
      let s = 0;
      lines.begin();
      for (const leg of legs ?? []) {
        const c = legColors[leg.kind];
        for (let k = 0; k + 1 < leg.points.length; k++) lines.add(leg.points[k], leg.points[k + 1], c);
        // A satellite sits at the end of the uplink and of every laser hop.
        if ((leg.kind === 'up' || leg.kind === 'laser') && s < MAX_ROUTE_SATS) {
          sats.set(s++, leg.points[leg.points.length - 1], ROUTE_COLORS.end, SIZES.sat);
        }
      }
      lines.end();
      sats.commit(s);
    },

    /** The travelling signal, or null for none. */
    setPulse(p) {
      if (p) pulse.set(0, p, ROUTE_COLORS.end, SIZES.pulse);
      pulse.commit(p ? 1 : 0);
    },

    /** Hides an end's name while it is on the far side of Earth. */
    hideOccludedLabels(camera) {
      group.worldToLocal(local.copy(camera.position));
      labels.forEach((label, i) => {
        const p = endKm[i];
        // Seen from the camera, a point on the globe is in view while the camera is above its horizon.
        label.visible = (local.x - p[0]) * p[0] + (local.y - p[1]) * p[1] + (local.z - p[2]) * p[2] > 0;
      });
    },
  };
}
