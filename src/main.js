import * as THREE from 'three';
import { createRenderer } from './scene/renderer.js';
import { createStarfield } from './scene/starfield.js';
import { createTextureStore } from './scene/textures.js';
import { createWorld } from './scene/world.js';
import { BODIES } from './data/bodies.js';
import { createClock, jdFromDate } from './astro/time.js';
import { createCameraController } from './camera/controller.js';
import { createOrbits } from './scene/orbits.js';
import { createLabels } from './scene/labels.js';
import { createScaleAnimator } from './scale.js';
import { createUI } from './ui/ui.js';

const MILKY_WAY_LO = '2k/2k_stars_milky_way.jpg';

function initialTexturePaths() {
  const paths = new Set([MILKY_WAY_LO]);
  for (const b of BODIES) {
    for (const set of Object.values(b.textures)) paths.add(set.lo);
    if (b.rings) paths.add(b.rings.texture.lo);
  }
  return [...paths];
}

function showProgress(done, total) {
  document.querySelector('#loading .fill').style.width = `${(100 * done) / total}%`;
}

async function main() {
  const container = document.getElementById('app');
  const view = createRenderer(container);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 1e-4, 1e9);
  view.setScene(scene, camera);

  const store = createTextureStore(view.renderer);
  await store.loadAll(initialTexturePaths(), showProgress);
  createStarfield(scene, store.get(MILKY_WAY_LO));

  const world = createWorld(scene, store);
  const clock = createClock({ jd: jdFromDate(new Date()) });

  world.compute(clock.jd, 0);
  let ui = null;
  const controller = createCameraController({
    camera,
    domElement: view.renderer.domElement,
    world,
    onFocusChange: (id) => ui?.setFocus(id),
  });
  controller.focus('earth', { instant: true });
  const scale = createScaleAnimator({ duration: 3 });
  const toggleScale = () => scale.toggle();
  const orbits = createOrbits(scene, world);
  const labels = createLabels(container, world, {
    onPick: (id) => controller.focus(id),
    canvas: view.renderer.domElement,
  });

  ui = createUI({ clock, controller, world, orbits, labels, scale, toggleScale });
  ui.setFocus(controller.focusId);

  document.getElementById('loading').classList.add('done');
  window.sim = { world, clock, store, scene, camera, view, controller, orbits, labels, scale, toggleScale, ui };

  let last = performance.now();
  const start = last;
  view.renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    clock.tick(dt);
    const focusRadiusBefore = world.radiusKm(controller.focusId);
    const extentBefore = world.extentKm();
    const tBefore = world.t;
    const t = scale.tick(dt);
    world.compute(clock.jd, t);
    if (t !== tBefore) {
      controller.applyScaleStep({
        focusRadiusBefore,
        focusRadiusAfter: world.radiusKm(controller.focusId),
        extentBefore,
        extentAfter: world.extentKm(),
      });
    }
    controller.update(dt);
    world.place(controller.originKm, camera, (now - start) / 1000);
    orbits.update({ jd: clock.jd, t, originKm: controller.originKm, focusId: controller.focusId, cameraDistanceKm: controller.distanceKm() });
    labels.update(camera, controller.focusId);
    view.render();
    labels.render(scene, camera);
    ui.update();
  });
}

if (location.protocol !== 'file:') main();
