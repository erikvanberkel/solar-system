import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * WebGL renderer with a logarithmic depth buffer (needed for the huge range
 * from just above a planet's surface to the whole system) and an HDR bloom
 * pipeline in which only very bright pixels (the Sun) glow.
 */
export function createRenderer(container, { maxPixelRatio = 2 } = {}) {
  const pixelRatio = () => Math.min(window.devicePixelRatio, maxPixelRatio);
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const size = new THREE.Vector2(container.clientWidth, container.clientHeight);
  const bloomPass = new UnrealBloomPass(size, 0.9, 0.5, 1.25);
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  let camera = null;

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const ratio = pixelRatio();
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    bloomPass.setSize(w * ratio, h * ratio);
    if (camera) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  function setScene(scene, cam) {
    renderPass.scene = scene;
    renderPass.camera = cam;
    camera = cam;
    resize();
  }

  function render() {
    composer.render();
  }

  window.addEventListener('resize', resize);

  return { renderer, composer, bloomPass, renderPass, resize, render, setScene };
}
