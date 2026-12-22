import * as THREE from 'three';
import { addShaderPatch } from './atmosphere.js';
import { addModelLight } from './modelShadow.js';
import { KM_PER_UNIT } from './units.js';
import { fetchJson, fetchOk } from '../fetchFile.js';
import { capFor, bodyPointKm } from '../astro/marsFixed.js';
import {
  createGroundHeights, gridSampler, gridPositions, gridTriangles, gridEdge, circleDeg, distanceKm,
} from '../astro/craterGround.js';

const SMALL_PICTURE_PX = 2048; // the ground pictures, on a device short of memory
const PATCH_SKIRT_KM = 0.05; // hangs from the patch's edge, over any crack between it and the ring
const RING_SKIRT_KM = 0.2; // hangs from the ring's edge, over the globe's sag between its corners
const RING_EDGE_POINTS = 720;

/** A grid of the ground as a mesh's shape: its nodes, lit by the slope between them. */
function gridGeometry(grid, heightM, centreKm) {
  const { cols, rows } = grid;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(gridPositions(grid, heightM, centreKm), 3));
  const uv = new Float32Array(2 * cols * rows);
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      uv[i++] = c / (cols - 1);
      uv[i++] = 1 - r / (rows - 1); // the picture's top row is the north
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(gridTriangles(cols, rows), 1));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A strip hanging `dropKm` below a closed run of points, each `{ p, uv }` with
 * `p` km from `centreKm`. It is lit as level ground, and painted as the ground
 * at its top. Every triangle is there twice, facing each way, so the strip shows
 * from both sides without its light being turned over on the far one.
 */
function skirtGeometry(points, centreKm, dropKm) {
  const n = points.length;
  const position = new Float32Array(6 * n), normal = new Float32Array(6 * n), uv = new Float32Array(4 * n);
  const up = new THREE.Vector3();
  points.forEach(({ p, uv: [u, v] }, k) => {
    up.set(p[0] + centreKm[0], p[1] + centreKm[1], p[2] + centreKm[2]).normalize();
    position.set([p[0], p[1], p[2], p[0] - dropKm * up.x, p[1] - dropKm * up.y, p[2] - dropKm * up.z], 6 * k);
    normal.set([up.x, up.y, up.z, up.x, up.y, up.z], 6 * k);
    uv.set([u, v, u, v], 4 * k);
  });
  const index = new Uint32Array(12 * n);
  for (let k = 0; k < n; k++) {
    const a = 2 * k, b = 2 * ((k + 1) % n);
    index.set([a, a + 1, b, b, a + 1, b + 1, a, b, a + 1, b, b + 1, a + 1], 12 * k);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

// The share of the sunlight that Mars's dusty sky still sheds into a shadow on the ground.
const SKYLIGHT = 0.3;

/** A grid with every other row and column left out. */
const halved = (grid) => ({ ...grid, cols: (grid.cols + 1) / 2, rows: (grid.rows + 1) / 2 });

/**
 * A crater's detailed ground, to set into Mars's globe: a fine patch round the
 * rover's drive and a coarser ring out past the crater's rim, both at their true
 * heights on the drawn globe. `header` and `heights` are the bundled ground (see
 * src/astro/craterGround.js). Returns:
 *  - `group`: to be added to Mars's spin group once `load()` has resolved;
 *  - `hole`: the hole to cut in the globe for it (view.setHole in mars.js);
 *  - `heightM(lat, lon)`: the ground's height, metres above Mars's mean level;
 *  - `patchCentreKm`: the group's place in Mars's body frame;
 *  - `release()`: frees the meshes and the pictures.
 * A device short of memory gets the smaller picture and every other height.
 * `light`, if given, is the light of the rover that stands on the patch (see
 * createModelLight): its shadow falls on the ground.
 */
export function createCraterGround({ store, header, heights, light = null }) {
  const { patch, ring } = header;
  const ground = createGroundHeights(header, heights);
  const ringHeightM = gridSampler(ring, heights, patch.cols * patch.rows);
  const small = store.maxSize < 8192;
  const patchPicture = small ? patch.picture.lo : patch.picture.hi;

  const centreDeg = [(patch.latDeg[0] + patch.latDeg[1]) / 2, (patch.lonDeg[0] + patch.lonDeg[1]) / 2];
  const patchCentreKm = bodyPointKm(...centreDeg, ground.heightM(...centreDeg) / 1000);

  const group = new THREE.Group();
  group.name = `${header.crater} ground`;
  group.position.fromArray(patchCentreKm).divideScalar(KM_PER_UNIT);
  group.scale.setScalar(1 / KM_PER_UNIT); // the meshes are in km
  const disposables = [];

  function mesh(geometry, material) {
    disposables.push(geometry);
    group.add(new THREE.Mesh(geometry, material));
  }

  /** A grid's edge as skirt points, with the picture's place of each. */
  function edgePoints(grid, geometry) {
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    return gridEdge(grid.cols, grid.rows).map((i) => ({
      p: [position.getX(i), position.getY(i), position.getZ(i)],
      uv: [uv.getX(i), uv.getY(i)],
    }));
  }

  async function load() {
    const size = small ? { width: SMALL_PICTURE_PX } : {};
    const [patchMap, ringMap] = await Promise.all([store.loadOne(patchPicture, size), store.loadOne(ring.picture, size)]);

    // The patch, and a skirt round its edge.
    const patchGrid = small ? halved(patch) : patch;
    const patchMaterial = new THREE.MeshStandardMaterial({ map: patchMap, roughness: 1, metalness: 0 });
    if (light) addModelLight(patchMaterial, light, { sunlight: false, skylight: SKYLIGHT });
    const patchGeometry = gridGeometry(patchGrid, ground.heightM, patchCentreKm);
    mesh(patchGeometry, patchMaterial);
    mesh(skirtGeometry(edgePoints(patchGrid, patchGeometry), patchCentreKm, PATCH_SKIRT_KM), patchMaterial);

    // The ring, cut to a circle: beyond it the globe shows.
    const ringGrid = small ? halved(ring) : ring;
    const ringMaterial = new THREE.MeshStandardMaterial({ map: ringMap, roughness: 1, metalness: 0 });
    addShaderPatch(ringMaterial, 'ringEdge', (shader) => {
      shader.uniforms.ringRadiusKm = { value: ring.radiusKm };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float fromCentreKm;\nvarying float vFromCentreKm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFromCentreKm = fromCentreKm;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float ringRadiusKm;\nvarying float vFromCentreKm;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vFromCentreKm > ringRadiusKm) discard;');
    });
    const ringGeometry = gridGeometry(ringGrid, ringHeightM, patchCentreKm);
    const fromCentreKm = new Float32Array(ringGrid.cols * ringGrid.rows);
    const [s, n] = ring.latDeg, [w, e] = ring.lonDeg;
    for (let r = 0, i = 0; r < ringGrid.rows; r++) {
      const lat = n - ((n - s) * r) / (ringGrid.rows - 1);
      for (let c = 0; c < ringGrid.cols; c++) {
        fromCentreKm[i++] = distanceKm(ring.centreDeg[0], ring.centreDeg[1], lat, w + ((e - w) * c) / (ringGrid.cols - 1));
      }
    }
    ringGeometry.setAttribute('fromCentreKm', new THREE.BufferAttribute(fromCentreKm, 1));
    mesh(ringGeometry, ringMaterial);

    // A skirt round the ring's circle, at the globe's level there. (It has no distances from the centre: none of it is cut.)
    const circle = circleDeg(ring.centreDeg, ring.radiusKm, RING_EDGE_POINTS).map(([lat, lon]) => ({
      p: bodyPointKm(lat, lon).map((x, k) => x - patchCentreKm[k]),
      uv: [(lon - w) / (e - w), (lat - s) / (n - s)],
    }));
    mesh(skirtGeometry(circle, patchCentreKm, RING_SKIRT_KM), ringMaterial);

    disposables.push(patchMaterial, ringMaterial);
  }

  function release() {
    group.removeFromParent();
    group.clear();
    for (const d of disposables.splice(0)) d.dispose();
    store.release(patchPicture);
    store.release(ring.picture);
  }

  return {
    group,
    hole: capFor(ring.centreDeg[0], ring.centreDeg[1], ring.radiusKm),
    heightM: ground.heightM,
    patchCentreKm,
    load,
    release,
  };
}

/** The bundled ground of a crater ('gale', 'jezero'), read and ready to load; `light` as for createCraterGround. */
export async function fetchCraterGround(store, crater, light = null) {
  const header = await fetchJson(`data/ground/${crater}.json`);
  const bytes = await (await fetchOk(`data/${header.heights}`)).arrayBuffer();
  return createCraterGround({ store, header, heights: new Int16Array(bytes), light });
}
