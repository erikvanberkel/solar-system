import * as THREE from 'three';
import { METRE } from './units.js';
import { addModelLight, createModelLight } from './modelShadow.js';
import { fetchJson, fetchOk } from '../fetchFile.js';

function loadTexture(url) {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false; // the converters keep glTF's texture coordinates
      resolve(texture);
    }, undefined, () => reject(new Error(`${url}: failed to load`)));
  });
}

/**
 * Reads a model in the app's own plain format (see
 * scripts/convert-voyager-model.mjs): a JSON header and one binary holding
 * positions, normals, optionally texture coordinates, and indices. Gives the
 * header and the binary's parts as attributes (uv null if there are none).
 */
export async function loadModelBuffers(baseUrl) {
  const [header, buffer] = await Promise.all([
    fetchJson(`${baseUrl}.json`),
    fetchOk(`${baseUrl}.bin`).then((r) => r.arrayBuffer()),
  ]);
  const n = header.vertexCount;
  return {
    header,
    position: new THREE.BufferAttribute(new Float32Array(buffer, 0, 3 * n), 3),
    normal: new THREE.BufferAttribute(new Int8Array(buffer, header.normalsOffset, 3 * n), 3, true),
    uv: header.uvsOffset === undefined ? null : new THREE.BufferAttribute(new Float32Array(buffer, header.uvsOffset, 2 * n), 2),
    index: new THREE.BufferAttribute(new Uint32Array(buffer, header.indicesOffset, header.indexCount), 1),
  };
}

/** The texture files a model's materials name, beside the model, in their order (null for a material without). */
export function loadModelMaps(baseUrl, header) {
  const folder = baseUrl.slice(0, baseUrl.lastIndexOf('/') + 1);
  return Promise.all(header.materials.map((m) => (m.map ? loadTexture(folder + m.map) : null)));
}

/** A material of a model's header, with its texture if it has one, lit by `light` (see createModelLight). */
export function createModelMaterial(m, map, light) {
  // Darkened a little: at full strength the sunlit side is bright enough to trip the Sun's bloom.
  const color = new THREE.Color(m.color[0], m.color[1], m.color[2]).multiplyScalar(0.68);
  const material = new THREE.MeshStandardMaterial({
    color,
    map,
    metalness: m.metalness,
    roughness: Math.max(m.roughness, 0.9),
    // A trace of its own colour, so the side turned from the Sun is not a black hole.
    emissive: color.clone().multiplyScalar(0.035),
    side: THREE.DoubleSide,
  });
  addModelLight(material, light);
  return material;
}

/**
 * Loads a spacecraft model (see loadModelBuffers), with a material per group.
 * A material may name a texture file beside the model.
 * `parts` names sets of materials that can be hidden together (Cassini's Huygens probe).
 * `light` is the light its materials are lit by (see createModelLight): its own,
 * unless it is to share one with another model. `sphere` holds the model, in its metres.
 */
export async function loadSpacecraftModel(baseUrl, light = createModelLight()) {
  const { header, position, normal, uv, index } = await loadModelBuffers(baseUrl);
  const maps = await loadModelMaps(baseUrl, header);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  if (uv) geometry.setAttribute('uv', uv);
  geometry.setIndex(index);
  for (const g of header.groups) geometry.addGroup(g.start, g.count, g.material);
  const materials = header.materials.map((m, i) => createModelMaterial(m, maps[i], light));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, materials);
  return { mesh, radiusM: header.radiusM, parts: header.parts ?? {}, light, sphere: geometry.boundingSphere };
}

/**
 * A function pointing `object`'s +Y axis along a direction (scene frame); roll
 * is held against ecliptic north, like a star lock.
 */
export function createPointer(object) {
  const y = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const NORTH = new THREE.Vector3(0, 1, 0);
  return (dir) => {
    y.copy(dir).normalize();
    z.copy(NORTH).addScaledVector(y, -NORTH.dot(y));
    if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
    z.normalize();
    x.crossVectors(y, z);
    object.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
  };
}

/**
 * A spacecraft as something the world can hold: positioned like a body, but
 * turning itself so its model's +Y axis (Voyager's dish, Parker's heat shield)
 * points at a target.
 * `magnify` draws it larger than life; real spacecraft are a few metres across.
 */
export function createSpacecraftView({ id, name, color, model, magnify }) {
  const group = new THREE.Group();
  group.name = id;
  model.mesh.scale.setScalar(magnify * METRE);
  group.add(model.mesh);

  return {
    id,
    body: { name, color },
    group,
    mesh: model.mesh,
    modelLight: model.light,
    shadowCaster: { root: model.mesh, centre: model.sphere.center, radius: model.sphere.radius },
    pickables: [],
    /** Hidden objects get no label. */
    hidden: true,
    radiusKm: (model.radiusM * magnify) / 1000,
    /** Shows or hides a named part of the model (see loadSpacecraftModel). */
    setPartVisible(name, on) {
      for (const i of model.parts[name] ?? []) model.mesh.material[i].visible = on;
    },
    /** Points the model's +Y axis along a direction (see createPointer). */
    pointAt: createPointer(model.mesh),
    update() {},
  };
}
