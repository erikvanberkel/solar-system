import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRenderer } from './scene/renderer.js';
import { createStarfield } from './scene/starfield.js';

const container = document.getElementById('app');
const view = createRenderer(container);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1e-4, 1e9);
camera.position.set(0, 0, 10);
view.setScene(scene, camera);

const controls = new OrbitControls(camera, view.renderer.domElement);
controls.enableDamping = true;

new THREE.TextureLoader().load('textures/2k/2k_stars_milky_way.jpg', (tex) => createStarfield(scene, tex));

view.renderer.setAnimationLoop(() => {
  controls.update();
  view.render();
});
