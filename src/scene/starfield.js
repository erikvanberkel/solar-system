import * as THREE from 'three';
import { SKY_TILT_X_RAD } from '../astro/frames.js';

// Keeps the sky behind the planets, and well under the bloom threshold.
const INTENSITY = 0.55;

/** The Milky Way and the stars at infinity, as they really lie around the planets. */
export function createStarfield(scene, texture) {
  setStarfieldTexture(scene, texture);
  scene.backgroundIntensity = INTENSITY;
  scene.backgroundRotation.set(SKY_TILT_X_RAD, 0, 0);
}

export function setStarfieldTexture(scene, texture) {
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  scene.background = texture;
}
