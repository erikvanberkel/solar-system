import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';
import { addRimHaze, createAtmosphere } from './atmosphere.js';

/**
 * Generic textured body. `group` is positioned in the world each frame; `spin`
 * carries the IAU orientation (local +Y = pole, +X = prime meridian); the mesh
 * is flattened along the pole for oblate planets. Bodies with an atmosphere get
 * a glow shell and a lit-side rim haze.
 */
export function createPlanetView(body, store, { material } = {}) {
  const group = new THREE.Group();
  group.name = body.id;
  const spin = new THREE.Group();
  group.add(spin);

  const radius = body.equatorialRadiusKm / KM_PER_UNIT;
  material ??= new THREE.MeshStandardMaterial({
    map: store.get(body.textures.map.lo),
    roughness: 1,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), material);
  mesh.scale.y = body.polarRadiusKm / body.equatorialRadiusKm;
  mesh.userData.bodyId = body.id;
  spin.add(mesh);

  let atmosphere = null;
  let rim = null;
  if (body.atmosphere) {
    atmosphere = createAtmosphere({ radiusUnits: radius, ...body.atmosphere });
    mesh.add(atmosphere.mesh);
    rim = addRimHaze(material, { color: body.atmosphere.color, strength: 0.35 * body.atmosphere.intensity });
  }

  const sunWorld = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  const extras = [];

  const view = {
    id: body.id,
    body,
    group,
    spin,
    mesh,
    material,
    pickables: [mesh],
    /** Per-frame hooks added by specialised views (Earth, rings). */
    extras,
    async setTextureSet() {},
    update(frame) {
      sunWorld.copy(frame.sunPosUnits);
      sunDir.copy(sunWorld).sub(group.position).normalize();
      if (atmosphere) atmosphere.update(mesh, frame.camera.position, sunWorld);
      if (rim) rim.sunDirView.value.copy(sunDir).transformDirection(frame.camera.matrixWorldInverse);
      for (const fn of extras) fn(frame, { sunWorld, sunDir });
    },
  };
  return view;
}
