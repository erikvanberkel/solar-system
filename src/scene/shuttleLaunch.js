import * as THREE from 'three';
import { createModelLight } from './modelShadow.js';
import { createSiteStage } from './siteStage.js';
import { addFill } from './fillLight.js';
import { createFlame } from './launchFlame.js';
import { createOrbiter, loadShuttleModels } from './shuttleModel.js';
import { createPad } from './pad39b.js';
import { PAD_39B, siteToScene } from '../astro/launchSite.js';
import { SHUTTLE_ASCENT, boosterFallAt, shuttleBurning, stackFootAt, stackMiddleAt, tankFallAt } from '../astro/shuttleAscent.js';
import { STS31, armAt, doorsAt } from '../astro/sts31.js';
import { seededRandom } from '../astro/plume.js';
import { allOrNone } from '../allOrNone.js';
import { add } from '../astro/vec3.js';
import { smoothstep } from '../scale.js';

// How the parts hang together, in metres along the orbiter's axes (see createOrbiter), from NASA's drawings.
const TANK = [0, 12.17, -8.55];
const BOOSTER = [6.36, 2.74, -8.55];
const BOOSTER_HALF_M = 22.6;
const FOOT_M = BOOSTER[1] - BOOSTER_HALF_M; // what it stands on: the boosters' skirts
// Where the main engines end, and how far their flames point away from the tank (degrees).
const ENGINES = [[0, -16.7, 2.0, 14], [-1.35, -17, -0.85, 9], [1.35, -17, -0.85, 9]];
const PUFFS = 1100;
const DEG = Math.PI / 180;

/** What each puff of smoke is like, whatever the moment. */
function makePuffs() {
  const random = seededRandom(39);
  return Array.from({ length: PUFFS }, (_, i) => ({
    ground: i % 9 < 5, share: random(), angle: 2 * Math.PI * random(), a: random(), b: random(), c: random(), side: random() < 0.5 ? 1 : -1, picture: Math.floor(4 * random()), turn: 2 * Math.PI * random(),
  }));
}

/**
 * Discovery leaving Launch Complex 39B with its tank and boosters, for its
 * guided tour (see createSiteStage). `stack` is a mark for the world at the
 * shuttle itself, for the camera to be near far from the pad; `fill` is a soft
 * light on it (see addFill).
 */
export async function createShuttleLaunch({ scene, store }) {
  const light = createModelLight();
  const [models, stage] = await allOrNone([
    loadShuttleModels(),
    createSiteStage({ id: 'pad39b', name: 'Discovery', scene, store, site: PAD_39B, light, puffs: PUFFS }),
  ]);
  const pad = createPad();
  stage.metres.add(pad);

  const shuttle = new THREE.Group(); // its foot at its origin
  const rolled = new THREE.Group();
  const parts = new THREE.Group(); // the orbiter's axes, the tank's line through the origin
  parts.position.set(0, -FOOT_M, -TANK[2]);
  rolled.add(parts);
  shuttle.add(rolled);
  stage.metres.add(shuttle);

  const orbiter = createOrbiter(models.orbiter, light);
  orbiter.pose({ doors: doorsAt(STS31.liftoff), arm: armAt(STS31.liftoff) });
  parts.add(orbiter.root);
  const tankModel = models.tank.build(light), boosterModel = models.booster.build(light);
  const tank = new THREE.Group();
  tank.add(...tankModel.parts.values());
  parts.add(tank);
  const boosters = [1, -1].map((side) => {
    const hung = new THREE.Group();
    for (const mesh of boosterModel.parts.values()) hung.add(side === 1 ? mesh : mesh.clone());
    const flame = createFlame({ core: [9.5, 7.6, 5], fringe: [3.6, 1.35, 0.32], flicker: 0.85, falloff: 1.15 });
    flame.mesh.position.y = -BOOSTER_HALF_M + 0.4;
    hung.add(flame.mesh);
    parts.add(hung);
    return { hung, flame, side };
  });
  // Hydrogen burns clear: a pale blue cone, brightest at the nozzle.
  const engines = ENGINES.map(([x, y, z, tilt]) => {
    const flame = createFlame({ core: [1.5, 1.6, 2.4], fringe: [0.3, 0.36, 0.85], flicker: 0.2, falloff: 1.9 });
    flame.mesh.position.set(x, y, z);
    flame.mesh.rotation.x = -tilt * DEG;
    parts.add(flame.mesh);
    return flame;
  });

  const puffs = makePuffs();
  const { boostersGone } = SHUTTLE_ASCENT;

  function writeSmoke(put, s) {
    for (const p of puffs) {
      if (p.ground) {
        // The trench under the pad throws the boosters' smoke out to the north; the main engines' steam comes first, to the south.
        const early = p.b < 0.3 && p.side > 0;
        const born = early ? -5.6 + 5 * p.share : -0.1 + 6.5 * p.share ** 1.2, age = s - born;
        if (age <= 0 || age > 70) continue;
        const strong = early ? 0.4 : 1;
        const speed = 44 * (0.3 + 0.7 * p.a) * strong, far = 26 + (speed / 0.42) * (1 - Math.exp(-0.42 * age));
        const angle = early ? Math.PI * 0.62 + 0.4 * (p.angle / Math.PI - 1) : -Math.PI * 0.56 + (p.b < 0.85 ? 0.7 : 1.5) * (p.angle / Math.PI - 1);
        const size = (6 + 13 * p.c) * (0.5 + 0.75 * Math.sqrt(age)) * (early ? 0.36 : 1);
        const y = 4 * Math.exp(-far / 60) + 0.35 * size + (early ? 0.8 : 2.2 * p.c + 3 * p.a * p.b) * age;
        put(far * Math.cos(angle), y, 4 + far * Math.sin(angle), size, 0.95 * smoothstep(0, 0.35, age), early ? 0 : 0.95 * Math.exp(-2.4 * age) * (1 - p.a * 0.6), p.picture, p.turn + 0.04 * p.side * age,
          smoothstep(-1, 1, 0.6 * Math.cos(angle) * Math.min(1, far / 70) + 0.9 * Math.min(1, y / 45) - 0.35 + 0.5 * (p.c - 0.5)));
      } else {
        // The boosters' smoke, left behind along the climb, more of it lately.
        const reach = Math.min(s, 38);
        const age = reach * p.share ** 1.8 + 0.12, born = Math.min(s - age, boostersGone - 3);
        if (born < 0) continue;
        const old = s - born, foot = stackFootAt(born), height = foot.y / 1000;
        const drop = 42 + 34 * p.a; // where the flame turns to smoke
        const thin = Math.exp(-height / 24), size = (5 + 4.5 * p.c + 6.6 * Math.sqrt(old)) * (1 + height / 9);
        const y = foot.y - drop * Math.cos(foot.lean);
        if (y < 0.3 * size + 10 && s < 20) continue;
        // Two trails, side by side across its way as far as it has rolled.
        const across = p.side * BOOSTER[0];
        put(foot.x - drop * Math.sin(foot.lean) + across * Math.cos(foot.roll) + (p.b - 0.5) * size * 0.8, y, -across * Math.sin(foot.roll) + (p.c - 0.5) * size * 0.8,
          size, 0.9 * thin * smoothstep(0, 0.2, old), Math.exp(-3 * old) * thin, p.picture, p.turn + 0.08 * p.side * old, smoothstep(-0.5, 0.5, p.b - 0.45 + 0.35 * (p.a - 0.5)));
      }
    }
    // The small rockets that push the boosters off: a second of fire at both their ends.
    const off = s - boostersGone;
    if (off > 0 && off < 3.5) {
      const foot = stackFootAt(s);
      for (let k = 0; k < 90; k++) {
        const p = puffs[k * 7], age = off - 0.8 * p.share;
        if (age <= 0) continue;
        const along = (p.a < 0.5 ? 2 : 43) - 22 * age * (0.3 + p.c), out = p.side * (BOOSTER[0] + 2 + 5 * age * p.b);
        put(foot.x + along * Math.sin(foot.lean), foot.y + along * Math.cos(foot.lean) - 3 * p.c, out, 1.6 + 7 * age, 0.55 * Math.exp(-1.7 * age), Math.exp(-3.5 * age), p.picture, p.turn, 0.7);
      }
    }
  }

  function pose(s) {
    const foot = stackFootAt(s), height = foot.y / 1000;
    const burn = shuttleBurning(s);
    // Held down while the main engines come up, it sways a little and back.
    const sway = 0.008 * smoothstep(-6.2, -3.6, s) * (1 - smoothstep(-3.2, -0.2, s));
    shuttle.position.set(foot.x, foot.y, 0);
    shuttle.rotation.set(-sway, 0, -foot.lean);
    rolled.rotation.y = foot.roll;
    pad.visible = height < 30;
    const wide = 1 + Math.min(4.5, height / 9);
    const fall = boosterFallAt(s);
    for (const { hung, flame, side } of boosters) {
      hung.visible = s < boostersGone + 60;
      hung.position.set(side * (BOOSTER[0] + fall.out), BOOSTER[1] - fall.back, BOOSTER[2] - fall.down);
      hung.rotation.set(fall.tumble, 0, -side * fall.tumble);
      const last = 0.05 * (1 - smoothstep(boostersGone, boostersGone + 14, s)); // they smoulder on
      const strength = s < 0 ? 0 : Math.max(burn.boosters, last);
      flame.set({ reach: 88 * (0.35 + 0.65 * burn.boosters), halfWidth: 5.4 * wide, spread: 0.36 / Math.sqrt(wide), strength, seconds: s });
    }
    const away = tankFallAt(s);
    tank.visible = s < SHUTTLE_ASCENT.end;
    tank.position.set(TANK[0], TANK[1] - away.back, TANK[2] - away.away);
    tank.rotation.x = away.tumble;
    for (const flame of engines) flame.set({ reach: 22 + 8 * Math.min(1, height / 40), halfWidth: 1.5 * (1 + Math.min(3, height / 18)), spread: 0.62, strength: 0.75 * burn.engines, seconds: s });
  }

  const materials = [...orbiter.materials, ...tankModel.materials, ...boosterModel.materials];
  const fill = addFill(materials);
  stage.play({
    startJd: STS31.liftoff, pose, root: shuttle, radius: 42, materials, writeSmoke, offGround: 22,
  });

  const mark = new THREE.Group();
  let trueKm = [0, 0, 0];
  const stack = {
    id: 'stack',
    view: { id: 'stack', body: { name: 'Discovery', color: '#ffffff' }, group: mark, hidden: true, pickables: [], update() {} },
    radiusKm: 0.03,
    frameDistanceKm: 0.2,
    lightsItself: true,
    compute(jd, t, planets) {
      trueKm = planets.earth;
      const frame = PAD_39B.frame(jd);
      return add(stage.placeKm(frame, t, planets), siteToScene(frame, stackMiddleAt((jd - STS31.liftoff) * 86400)));
    },
    trueHeliocentricKm: () => trueKm,
  };
  return { ...stage, stack, fill };
}
