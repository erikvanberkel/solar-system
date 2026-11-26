import * as THREE from 'three';

/** Dimmed Milky Way panorama rendered at infinity behind everything. */
export function createStarfield(scene, texture) {
  setStarfieldTexture(scene, texture);
  scene.backgroundIntensity = 0.35;
}

export function setStarfieldTexture(scene, texture) {
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  scene.background = texture;
}
