import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// three.js stores a depth of log2(1 + w), w being the distance in scene units.
// With a unit of 1000 km that is all but linear near the camera, in steps of
// about a metre: the parts of a rover seen from beside it cut through each
// other. Stored here instead is log2(w), counted from DEPTH_FLOOR (a tenth of
// a metre, nearer than the camera draws anything), which resolves a few
// millionths of the distance at every range. logDepthBufFC is three.js's own
// 2 / log2(far + 1).
const DEPTH_FLOOR_LOG2 = Math.log2(1e-7).toFixed(4);
THREE.ShaderChunk.logdepthbuf_vertex = `#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	vFragDepth = gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`;
THREE.ShaderChunk.logdepthbuf_fragment = `#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : clamp( ( log2( vFragDepth ) - ( ${DEPTH_FLOOR_LOG2} ) ) / ( 2.0 / logDepthBufFC - ( ${DEPTH_FLOOR_LOG2} ) ), 0.0, 1.0 );
#endif`;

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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
