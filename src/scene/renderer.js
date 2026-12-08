import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * WebGL renderer with a logarithmic depth buffer (needed for the huge range
 * from just above a planet's surface to the whole system) and an HDR bloom
 * pipeline in which only very bright pixels (the Sun) glow. `smoothing` is the
 * number of samples taken per pixel, so that edges and thin lines are not jagged.
 */
export function createRenderer(container, { maxPixelRatio = 2, smoothing = 4 } = {}) {
  const pixelRatio = () => Math.min(window.devicePixelRatio, maxPixelRatio);
  // The scene is drawn into the bloom pipeline's own picture, so the smoothing is
  // asked for there (below): on the canvas itself it would smooth nothing.
  const renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(container.clientWidth, container.clientHeight);
  // Leaves colours as the maps give them, up to the brightest tenth; a filmic curve
  // washes out a sunlit planet.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const ratio = pixelRatio();
  const target = new THREE.WebGLRenderTarget(container.clientWidth * ratio, container.clientHeight * ratio, {
    type: THREE.HalfFloatType,
    samples: smoothing,
  });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const size = new THREE.Vector2(container.clientWidth, container.clientHeight);
  // Glows from a brightness of 1.25 up. The Sun's surface stays just under it (see sun.js).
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
