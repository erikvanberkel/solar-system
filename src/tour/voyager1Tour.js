import { VOYAGER_1_LIFTOFF_JD } from '../astro/ascent.js';
import { jdFromDate } from '../astro/time.js';
import { createLaunch } from '../scene/launch.js';
import { createPlanetDots } from '../scene/planetDots.js';
import { addShaderPatch } from '../scene/atmosphere.js';
import { createHeliosphere } from '../scene/heliosphere.js';
import { createSmoothLine } from '../scene/smoothLine.js';
import { KM_PER_UNIT } from '../scene/units.js';
import { bodyOrientation, bodyToScene, sceneBasis } from '../astro/rotation.js';
import { eclToScene } from '../astro/frames.js';
import { heliocentricPositions } from '../astro/ephemeris.js';
import { HELIOSPHERE_KM, PORTRAIT_PLANETS, SLINGSHOT_DAYS, voyager1Shots } from './voyager1.js';

// How wide the planets' points of light are, in points on the screen: Venus shines right beside Earth, which is the one to look at.
const DOT_PT = { earth: 10, venus: 4 };
const PATH_POINTS = 700;

/**
 * Lights a craft softly from beside the camera, as a film crew would: seen from
 * its shaded side it is otherwise a black shape. Gives the uniform of its strength.
 */
function addFill(materials) {
  const fill = { value: 0 };
  for (const material of materials) {
    addShaderPatch(material, 'tourFill', (shader) => {
      shader.uniforms.tourFill = fill;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float tourFill;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * tourFill * (0.15 + 1.1 * pow(max(dot(normal, normalize(vec3(-0.55, 0.6, 0.58))), 0.0), 1.5));`);
    });
  }
  return fill;
}

/**
 * The way of `positionKm(jd)` (scene axes) past Jupiter as the Sun sees it, for
 * the slingshot: the scenario's own path is drawn moved along with Jupiter near
 * it, which hides how the planet drags the craft along. Bright where it has been, faint ahead.
 */
function createSlingshotPath(around, color, widthPx, positionKm) {
  const line = createSmoothLine({
    capacity: PATH_POINTS + 1, color, opacity: 0.95, widthPx, floats: ['ahead'], shade: 'alpha *= vAhead > 0.0 ? 0.22 : 1.0;',
  });
  // Closest together at the pass itself, where the path bends.
  const points = Array.from({ length: PATH_POINTS + 1 }, (_, i) => {
    const x = (2 * i) / PATH_POINTS - 1;
    const jd = around + 2.5 * SLINGSHOT_DAYS * Math.sign(x) * Math.abs(x) ** 2.6;
    return { jd, km: positionKm(jd) };
  });
  return {
    mesh: line.mesh,
    draw(jd, originKm) {
      points.forEach(({ jd: at, km }, i) => {
        for (let k = 0; k < 3; k++) line.positions[3 * i + k] = (km[k] - originKm[k]) / KM_PER_UNIT;
        line.values.ahead[i] = at - jd;
      });
      line.commit(points.length);
    },
  };
}

/**
 * Voyager 1's guided tour, for createTourPlayer: the shots, and the scenery only
 * they need (the rocket and its launch site, the planets as points of light),
 * made when the tour first plays (the launch each time: it takes too much memory
 * to keep). `flight()` and `craft()` give the scenario's flight and craft (see
 * createVoyager and addCraft); `end` is the scenario's own way of taking the view back.
 */
export function createVoyager1Tour({ scene, world, store, clock, flight, craft, end }) {
  let launch = null; // while the tour runs
  let loading = null; // the launch, on its way
  let dots = null;
  let paths = [];
  let bubble = null;
  let fillLight = null;
  const earth = () => world.views.get('earth');

  /** What is in the picture for a shot, or for none of them. */
  function stage({ craft: withCraft, lines, ownPath, launch: atLaunch, dots: withDots, fill = 0 }) {
    const { view, path: flown } = craft();
    view.group.visible = !!(withCraft || lines);
    flown.line.visible = !!lines && !ownPath;
    for (const path of paths) path.mesh.visible = !!ownPath;
    bubble.mesh.visible = false;
    fillLight.value = fill;
    launch.show(!!atLaunch);
    dots.show(!!withDots);
    earth().showAir(!atLaunch); // the launch has a sky of its own, seen from inside
  }

  return {
    name: 'Voyager 1: a guided tour',
    minutes: 3,
    sound: 'sounds/voyager1-tour.mp3', // made by scripts/build-tour-sound.py
    async prepare() {
      if (launch) return;
      loading ??= createLaunch({ scene, store, liftoffJd: VOYAGER_1_LIFTOFF_JD }).finally(() => { loading = null; });
      const made = await loading;
      if (launch) return; // closed and played again meanwhile: the other play has set it up
      launch = made;
      world.addObject(launch.object);
      if (dots) return; // the rest is there from the last time
      const { jd } = flight().events.jupiter;
      paths = [
        createSlingshotPath(jd, '#ffd27d', 2.2, (at) => eclToScene(flight().positionKm(at))),
        createSlingshotPath(jd, '#b9bfc9', 1.4, (at) => eclToScene(heliocentricPositions(at).jupiter)),
      ];
      bubble = createHeliosphere(HELIOSPHERE_KM);
      scene.add(bubble.mesh, ...paths.map((p) => p.mesh));
      fillLight = addFill(craft().view.mesh.material);
      dots = createPlanetDots(scene, PORTRAIT_PLANETS.map((id) => [id, DOT_PT[id] ?? 7]));
    },
    shots: () => voyager1Shots({
      voyager: flight(), positionKm: world.positionKm, moonPlace: (id, place) => bodyToScene(place, sceneBasis(bodyOrientation(id, clock.jd))), craftKm: craft().view.radiusKm, nowJd: jdFromDate(new Date()),
    }),
    enter: stage,
    /** Each frame, once everything stands where it will be drawn. */
    place(originKm, { shot, u }) {
      dots.place(world.views);
      for (const path of paths) if (path.mesh.visible) path.draw(clock.jd, originKm);
      bubble.update(shot.bubble?.(u) ?? 0, world.views.get('sun').group.position);
    },
    end() {
      stage({ craft: true, lines: true });
      end();
      world.removeObject(launch.object.id);
      launch.release();
      launch = null;
    },
  };
}
