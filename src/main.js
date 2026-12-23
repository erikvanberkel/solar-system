import * as THREE from 'three';
import { createRenderer } from './scene/renderer.js';
import { createStarfield } from './scene/starfield.js';
import { createTextureStore } from './scene/textures.js';
import { FULL_SIZE } from './scene/textureSwitcher.js';
import { createWorld } from './scene/world.js';
import { createModelShadows } from './scene/modelShadow.js';
import { BODIES, BODY_BY_ID } from './data/bodies.js';
import { createClock, jdFromDate, MAX_FRAME_DT } from './astro/time.js';
import { createCameraController } from './camera/controller.js';
import { createOrbits } from './scene/orbits.js';
import { createLabels } from './scene/labels.js';
import { showOverlays } from './scene/overlay.js';
import { createSmallMoons } from './scene/smallMoons.js';
import { createScaleAnimator } from './scale.js';
import { createUI } from './ui/ui.js';
import { createTourPlayer } from './tour/player.js';
import { createTourSound } from './tour/sound.js';
import { createTourScreen } from './ui/tourScreen.js';
import { createScenarioManager } from './scenarios/manager.js';
import { createDeepLinks } from './deeplink.js';
import { createStarlinkScenario } from './scenarios/starlink.js';
import { createVoyagerScenario } from './scenarios/voyager.js';
import { createVoyager2Scenario } from './scenarios/voyager2.js';
import { createJwstScenario } from './scenarios/jwst.js';
import { createParkerScenario } from './scenarios/parker.js';
import { createDiscoveryScenario } from './scenarios/discovery.js';
import { createCassiniScenario } from './scenarios/cassini.js';
import { createIssScenario } from './scenarios/iss.js';
import { createMessengerScenario } from './scenarios/messenger.js';
import { createNewHorizonsScenario } from './scenarios/newHorizons.js';
import { createJunoScenario } from './scenarios/juno.js';
import { createArtemisScenario } from './scenarios/artemis.js';
import { createCuriosityScenario } from './scenarios/curiosity.js';
import { createPerseveranceScenario } from './scenarios/perseverance.js';
import { deviceLimits } from './device.js';
import { showFailure } from './ui/failure.js';

const MILKY_WAY_LO = '2k/2k_starmap.jpg' + FULL_SIZE;
const MILKY_WAY_HI = '8k/8k_starmap.jpg';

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
  const limits = deviceLimits(navigator, location.search);
  const view = createRenderer(container, limits);
  // A phone or tablet that runs out of memory drops the graphics and leaves a blank page.
  view.renderer.domElement.addEventListener('webglcontextlost', () => showFailure('graphics'));
  const scene = new THREE.Scene();
  // Near plane at 1 m (a scene unit is 1,000 km): the space station is drawn at its real size.
  const camera = new THREE.PerspectiveCamera(45, 1, 1e-6, 1e9);
  view.setScene(scene, camera);

  const store = createTextureStore(view.renderer, { ...limits, ultra: new URLSearchParams(location.search).has('ultra') });
  await store.loadAll(initialTexturePaths(), showProgress);
  const starfield = createStarfield(scene, view.renderer, store);
  starfield.show(MILKY_WAY_LO);

  const world = createWorld(scene, store);
  // A device short of memory gets a coarser picture of a model's shadow.
  const modelShadows = createModelShadows(view.renderer, { size: store.roomy ? 2048 : 1024 });
  const clock = createClock({ jd: jdFromDate(new Date()) });

  world.compute(clock.jd, 0);
  // High-resolution maps follow the focus: load for the new body, release the old.
  let ui = null;
  const sharp = new Map(); // the bodies that have them, or are loading them: when they are there
  let hiResPending = 0;
  let linkOpening = true; // until then the focus is only Earth on the way to what the link names
  const showHiRes = () => { document.getElementById('hires').hidden = hiResPending === 0; };
  /** Gives these bodies their high-resolution maps, and takes them from the others. Resolves once they are in use. */
  function sharpen(...ids) {
    // A small moon has no view, and no maps.
    const wanted = new Set(ids.filter((id) => world.views.get(id)?.setTextureSet));
    for (const id of [...sharp.keys()].filter((id) => !wanted.has(id))) {
      sharp.delete(id);
      world.views.get(id).setTextureSet('lo');
    }
    for (const id of [...wanted].filter((id) => !sharp.has(id))) {
      hiResPending++;
      showHiRes();
      sharp.set(id, world.views.get(id).setTextureSet('hi')
        .catch((err) => console.warn('High-resolution textures failed to load', err))
        .finally(() => { hiResPending--; showHiRes(); }));
    }
    return Promise.all(sharp.values());
  }
  const controller = createCameraController({
    camera,
    domElement: view.renderer.domElement,
    world,
    onFocusChange: (id) => ui?.setFocus(id),
    // 8K maps swap in on arrival, not mid-flight, so decoding never stalls a flight.
    onArrive: (id) => { if (!linkOpening) sharpen(id); },
    pickExtra: (x, y) => smallMoons.pickAt(x, y),
  });
  controller.focus('earth', { instant: true });
  const scale = createScaleAnimator({ duration: 3 });
  const orbits = createOrbits(scene, world);
  const labels = createLabels(container, world, {
    onPick: (id) => controller.focus(id),
    canvas: view.renderer.domElement,
  });
  const smallMoons = createSmallMoons({
    scene,
    world,
    camera,
    domElement: view.renderer.domElement,
    onPick: (id) => controller.focus(id),
  });
  /** The small moons whose orbits are drawn: the one in focus, and the one pointed at, fainter. */
  function smallMoonOrbits() {
    const lines = [];
    if (BODY_BY_ID[controller.focusId]?.small) lines.push({ id: controller.focusId, opacity: 1 });
    if (smallMoons.hoverId && smallMoons.hoverId !== controller.focusId) lines.push({ id: smallMoons.hoverId, opacity: 0.5 });
    return lines;
  }

  const deps = { scene, camera, world, clock, controller, labels, store };
  const scenarios = createScenarioManager([
    // In order of launch.
    createVoyager2Scenario(deps), // August 1977
    createVoyagerScenario(deps), // September 1977
    createDiscoveryScenario(deps), // April 1990
    createCassiniScenario(deps), // 1997
    createIssScenario(deps), // 1998
    createMessengerScenario(deps), // 2004
    createNewHorizonsScenario(deps), // 2006
    createJunoScenario(deps), // August 2011
    createCuriosityScenario(deps), // November 2011
    createParkerScenario(deps), // 2018
    createStarlinkScenario(deps), // 2019
    createPerseveranceScenario(deps), // 2020
    createJwstScenario(deps), // December 2021
    createArtemisScenario(deps), // November 2022
  ]);

  // A guided tour takes over the clock, the camera and the scale until it ends.
  let shownBefore = null; // whether names and orbits showed before the tour
  const tourSound = createTourSound({ audio: new Audio() });
  const tour = createTourPlayer({
    clock,
    controller,
    world,
    scale,
    screen: createTourScreen({ player: () => tour, sound: tourSound, view: view.renderer.domElement }),
    sound: tourSound,
    hooks: {
      setLines(on) {
        shownBefore ??= { labels: labels.visible, orbits: orbits.visible };
        labels.setVisible(on ?? shownBefore.labels);
        orbits.setVisible(on ?? shownBefore.orbits);
        if (on === null) shownBefore = null;
      },
      // Where memory is short only what is in the picture gets them.
      sharpen: (now, next) => sharpen(...now, ...(store.roomy ? next : [])),
      setSky: starfield.setStrength,
      aspect: () => camera.aspect,
      nextFrame: () => new Promise((r) => requestAnimationFrame(r)),
    },
  });

  ui = createUI({ clock, controller, world, orbits, labels, scale, scenarios, tours: tour });
  ui.setFocus(controller.focusId);

  // A link such as ?scenario=starlink&step=flight opens straight into a scenario.
  const links = createDeepLinks({ scenarios, location, history, tours: tour });
  links.open()
    .catch((err) => console.warn('The link could not be opened', err))
    .finally(() => {
      linkOpening = false;
      if (!controller.isFlying() && !tour.active) sharpen(controller.focusId);
    });

  document.getElementById('loading').classList.add('done');
  if (store.roomy) {
    store.loadOne(MILKY_WAY_HI).then(() => starfield.show(MILKY_WAY_HI)).catch(() => {});
  }
  window.sim = { world, clock, store, scene, camera, view, controller, orbits, labels, smallMoons, scale, ui, scenarios, links, tour };

  let last = performance.now();
  const start = last;
  view.renderer.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    // Read before anything on the page changes this frame, so reading costs no fresh layout.
    const viewportWidthPx = view.renderer.domElement.clientWidth;
    const viewportHeightPx = view.renderer.domElement.clientHeight;
    // The cinematic view (Z) shows the worlds alone: no interface or names, as with H, and no lines either.
    const cinematic = tour.active ? !tour.lines : document.body.classList.contains('cinematic');
    showOverlays(camera, !cinematic);
    clock.tick(dt);
    scenarios.steerClock(clock);
    tour.update(dt);
    const focusRadiusBefore = world.radiusKm(controller.focusId);
    const extentBefore = world.extentKm();
    const tBefore = world.t;
    const t = scale.tick(dt);
    world.compute(clock.jd, t);
    if (t !== tBefore) {
      controller.applyScaleStep({
        tBefore,
        tAfter: t,
        focusRadiusBefore,
        focusRadiusAfter: world.radiusKm(controller.focusId),
        extentBefore,
        extentAfter: world.extentKm(),
      });
    }
    controller.update(dt);
    world.place(controller.originKm, camera, (now - start) / 1000);
    tour.place(controller.originKm);
    smallMoons.update({
      t,
      focusId: controller.focusId,
      cameraDistanceKm: controller.distanceKm(),
      scenarioRunning: scenarios.active !== null,
      labelsVisible: labels.visible,
      uiHidden: cinematic || document.body.classList.contains('ui-hidden'),
      originKm: controller.originKm,
      viewportWidthPx,
      viewportHeightPx,
      pixelRatio: view.renderer.getPixelRatio(),
    });
    scenarios.update({
      jd: clock.jd,
      dt: Math.min(dt, MAX_FRAME_DT),
      viewportWidthPx,
      viewportHeightPx,
      pixelRatio: view.renderer.getPixelRatio(),
    });
    if (!cinematic) {
      orbits.update({
        jd: clock.jd,
        t,
        originKm: controller.originKm,
        focusId: controller.focusId,
        cameraDistanceKm: controller.distanceKm(),
        extra: smallMoonOrbits(),
      });
    }
    labels.update({ camera, focusId: controller.focusId, widthPx: viewportWidthPx, heightPx: viewportHeightPx });
    modelShadows.update({ scene, camera, views: world.views, sunPosUnits: world.views.get('sun').group.position, heightPx: viewportHeightPx });
    view.render();
    labels.render(scene, camera);
    ui.update();
    links.sync();
  });
}

if (location.protocol !== 'file:') {
  main().catch((err) => {
    console.error(err);
    showFailure('start', err);
  });
}
