import * as THREE from 'three';
import { SKY_TILT_X_RAD } from '../astro/frames.js';

// Keeps the sky behind the planets, and well under the bloom threshold.
const INTENSITY = 0.55;

/** The Milky Way and the stars at infinity, as they really lie around the planets. */
export function createStarfield(scene, renderer, store) {
  let sky = null;
  scene.backgroundIntensity = INTENSITY;
  scene.backgroundRotation.set(SKY_TILT_X_RAD, 0, 0);

  return {
    /** Dims the sky to a share of its strength (0 to 1). */
    setStrength(share) {
      scene.backgroundIntensity = INTENSITY * share;
    },
    /**
     * Shows a loaded star map. The sky is drawn from a cube made of it. three.js
     * would make that cube itself, but would keep the map as well, and a depth
     * buffer for each of the cube's sides: more than the cube takes.
     */
    show(path) {
      const map = store.get(path);
      const cube = new THREE.WebGLCubeRenderTarget(map.image.height, { depthBuffer: false });
      map.mapping = THREE.EquirectangularReflectionMapping;
      cube.fromEquirectangularTexture(renderer, map);
      scene.background = cube.texture;
      sky?.dispose();
      sky = cube;
      store.release(path);
    },
  };
}
