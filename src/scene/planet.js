import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';
import { addRimHaze, createAtmosphere } from './atmosphere.js';
import { createRings, applyRingShadow } from './rings.js';
import { createTextureSwitcher } from './textures.js';
import { addEclipses } from './eclipse.js';
import { SHADOW_CASTERS } from '../astro/eclipse.js';
import { addSurfaceDetail } from './surfaceDetail.js';

/** The lit surface of a body: its map, and the slope of its ground where that has been measured. */
export const surfaceMaterial = (body, store) => new THREE.MeshStandardMaterial({
  map: store.get(body.textures.map.lo),
  roughness: 1,
  metalness: 0,
  ...(body.relief && { normalMap: store.get(body.textures.normal.lo), normalScale: new THREE.Vector2(body.relief, body.relief) }),
});

/**
 * Generic textured body. `group` is positioned in the world each frame; `spin`
 * carries the IAU orientation (local +Y = pole, +X = prime meridian); the mesh
 * is flattened along the pole for oblate planets. Bodies with an atmosphere get
 * a glow shell and a lit-side rim haze. Its moons' shadows fall on it, or its
 * planet's. `segments` is how finely the globe is divided, round and from pole
 * to pole.
 */
export function createPlanetView(body, store, { material = surfaceMaterial(body, store), segments = [128, 64] } = {}) {
  addSurfaceDetail(material, body);
  const group = new THREE.Group();
  group.name = body.id;
  const spin = new THREE.Group();
  group.add(spin);

  const radius = body.equatorialRadiusKm / KM_PER_UNIT;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, ...segments), material);
  mesh.scale.y = body.polarRadiusKm / body.equatorialRadiusKm;
  mesh.scale.z = (body.sideRadiusKm ?? body.equatorialRadiusKm) / body.equatorialRadiusKm;
  mesh.userData.bodyId = body.id;
  spin.add(mesh);

  let atmosphere = null;
  let rim = null;
  if (body.atmosphere) {
    atmosphere = createAtmosphere({ radiusUnits: radius, ...body.atmosphere });
    mesh.add(atmosphere.mesh);
    rim = addRimHaze(material, { color: body.atmosphere.color, strength: 0.35 * body.atmosphere.intensity });
  }

  let rings = null;
  let ringShadow = null;
  if (body.rings) {
    rings = createRings(body, store);
    spin.add(rings.mesh);
    ringShadow = applyRingShadow(material, {
      innerUnits: body.rings.innerKm / KM_PER_UNIT,
      outerUnits: body.rings.outerKm / KM_PER_UNIT,
      ringMap: store.get(body.rings.texture.lo),
      flattening: body.polarRadiusKm / body.equatorialRadiusKm,
    });
  }

  // The shadows of its moons, or of its planet (world.js says where they are).
  const casters = SHADOW_CASTERS[body.id] ?? [];
  const eclipse = casters.length ? addEclipses(material, casters) : null;

  // Texture slots that can switch between the 2K and the high-resolution set.
  const slots = [{ set: body.textures.map, apply: (t) => { material.map = t; } }];
  if (body.relief) slots.push({ set: body.textures.normal, apply: (t) => { material.normalMap = t; } });
  if (rings) {
    slots.push({ set: body.rings.texture, apply: (t) => { rings.material.uniforms.ringMap.value = t; } });
    slots.push({ set: body.rings.texture, apply: (t) => { ringShadow.ringMap.value = t; } });
  }

  const sunWorld = new THREE.Vector3();
  const sunLocal = new THREE.Vector3();
  const camLocal = new THREE.Vector3();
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
    rings,
    casters,
    eclipse,
    /** Its glow shell, if it has an atmosphere (see createAtmosphere). */
    atmosphere,
    /** Per-frame hooks added by specialised views (Earth, rings). */
    extras,
    slots,
    setTextureSet: createTextureSwitcher(store, slots),
    update(frame) {
      sunWorld.copy(frame.sunPosUnits);
      sunDir.copy(sunWorld).sub(group.position).normalize();
      if (atmosphere) atmosphere.update(mesh, frame.camera.position, sunWorld);
      if (rim) rim.sunDirView.value.copy(sunDir).transformDirection(frame.camera.matrixWorldInverse);
      if (rings) {
        spin.worldToLocal(sunLocal.copy(sunWorld)).normalize();
        spin.worldToLocal(camLocal.copy(frame.camera.position));
        rings.update(sunLocal, camLocal);
        ringShadow.ringSunDir.value.copy(sunLocal);
      }
      for (const fn of extras) fn(frame, { sunWorld, sunDir });
    },
  };
  return view;
}
