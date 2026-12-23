import * as THREE from 'three';

/** A square to draw once for every grain or puff of a cloud, with corners at ±1: add what differs between them as instanced attributes. */
export function createSprites() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

const size = new THREE.Vector2();

/** Keeps a uniform at the height (pixels) of the picture its mesh is being drawn into. */
export function trackPictureHeight(mesh, uniform) {
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    uniform.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
  };
}
