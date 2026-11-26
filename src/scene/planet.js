import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

/**
 * Generic textured body. `group` is positioned in the world each frame; `spin`
 * carries the IAU orientation (local +Y = pole, +X = prime meridian); the mesh
 * is flattened along the pole for oblate planets.
 */
export function createPlanetView(body, store) {
  const group = new THREE.Group();
  group.name = body.id;
  const spin = new THREE.Group();
  group.add(spin);

  const radius = body.equatorialRadiusKm / KM_PER_UNIT;
  const material = new THREE.MeshStandardMaterial({
    map: store.get(body.textures.map.lo),
    roughness: 1,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), material);
  mesh.scale.y = body.polarRadiusKm / body.equatorialRadiusKm;
  mesh.userData.bodyId = body.id;
  spin.add(mesh);

  return {
    id: body.id,
    body,
    group,
    spin,
    mesh,
    material,
    pickables: [mesh],
    async setTextureSet() {},
    update() {},
  };
}
