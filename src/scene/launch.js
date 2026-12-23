import * as THREE from 'three';
import { loadSpacecraftModel } from './spacecraft.js';
import { createModelLight } from './modelShadow.js';
import { createSiteStage } from './siteStage.js';
import { createFlame } from './launchFlame.js';
import { ASCENT, ROCKET_M, STAND_M, VOYAGER_1_LIFTOFF_JD, boosterFall, burning, rocketFootAt } from '../astro/ascent.js';
import { PAD_41 } from '../astro/launchSite.js';
import { seededRandom } from '../astro/plume.js';
import { allOrNone } from '../allOrNone.js';
import { smoothstep } from '../scale.js';

const ROCKET_HALF_M = ROCKET_M / 2; // the model is centred on the middle of its length
const BOOSTER_HALF_M = 12.95;
const BOOSTER_OUT_M = 3.12; // a booster's axis from the core's
const PUFFS = 900;

/** What the rocket stands on until it leaves: a steel table on a slab of concrete, in metres. */
function createStand() {
  const stand = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.8, emissive: 0x15181c });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9b978e, roughness: 1, emissive: 0x2a2c2e });
  const block = (material, [w, h, d], [x, y, z]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    stand.add(mesh);
  };
  block(concrete, [34, 1.6, 34], [0, 0.8, 0]);
  block(steel, [9, 1.4, 15], [0, STAND_M - 0.7, 0]);
  for (const x of [-3.6, 3.6]) for (const z of [-6.4, 0, 6.4]) block(steel, [1.3, STAND_M - 3, 1.3], [x, (STAND_M + 0.2) / 2, z]);
  return stand;
}

/** What each puff of smoke is like, whatever the moment: some come out along the ground, the rest are left behind in the air. */
function makePuffs() {
  const random = seededRandom(7);
  return Array.from({ length: PUFFS }, (_, i) => ({
    ground: i % 5 < 2, share: random(), angle: 2 * Math.PI * random(), a: random(), b: random(), c: random(), side: random() < 0.5 ? 1 : -1, picture: Math.floor(4 * random()), turn: 2 * Math.PI * random(),
  }));
}

/**
 * Voyager 1's Titan IIIE-Centaur leaving Cape Canaveral, for its guided tour (see
 * createSiteStage). Everything in it follows from the time since lift-off, so it
 * can be paused and wound back.
 */
export async function createLaunch({ scene, store }) {
  const light = createModelLight(); // shared, so the boosters and the core shade each other
  const [rocketModel, boosterModel, stage] = await allOrNone([
    loadSpacecraftModel('models/titan', light), loadSpacecraftModel('models/titan-booster', light),
    createSiteStage({ id: 'launch', name: 'Titan IIIE-Centaur', scene, store, site: PAD_41, light, puffs: PUFFS }),
  ]);
  const site = stage.metres;
  site.add(createStand());

  const rocket = new THREE.Group();
  site.add(rocket);
  rocketModel.mesh.rotation.y = Math.PI / 2; // the boosters stand north and south of the core, square to its way east
  rocket.add(rocketModel.mesh);
  const boosters = [1, -1].map((side) => {
    const hung = new THREE.Group();
    const mesh = side === 1 ? boosterModel.mesh : boosterModel.mesh.clone();
    if (side === -1) mesh.rotation.y = Math.PI;
    hung.add(mesh);
    const flame = createFlame({ core: [9, 7.2, 4.6], fringe: [3.2, 1.15, 0.25], flicker: 0.9, falloff: 1.3 });
    flame.mesh.position.y = -BOOSTER_HALF_M;
    hung.add(flame.mesh);
    rocket.add(hung);
    return { hung, flame, side };
  });
  // Titan's own fuel burns clear, a pale violet.
  const coreFlames = [-0.75, 0.75].map((z) => {
    const flame = createFlame({ core: [1.7, 1.5, 1.9], fringe: [0.42, 0.24, 0.6], flicker: 0.25, falloff: 1.6 });
    flame.mesh.position.set(0, -ROCKET_HALF_M + 0.9, z);
    rocket.add(flame.mesh);
    return flame;
  });
  const puffs = makePuffs();

  /** The smoke `s` seconds after lift-off: rolling out over the ground at first, and a trail hanging in the air. */
  function writeSmoke(put, s) {
    for (const p of puffs) {
      if (p.ground) {
        // Born under the rocket while its flame still reaches the ground.
        const born = -0.1 + 5.5 * p.share ** 1.2, age = s - born;
        if (age <= 0 || age > 60) continue;
        const speed = 26 * (0.3 + 0.7 * p.a), far = 9 + (speed / 0.5) * (1 - Math.exp(-0.5 * age));
        // Two ways out from under the pad, and a little all round.
        const angle = p.b < 0.7 ? (p.side > 0 ? 0 : Math.PI) + 0.8 * (p.angle / Math.PI - 1) : p.angle;
        const size = (3.5 + 8.5 * p.c) * (0.5 + 0.8 * Math.sqrt(age));
        const y = 0.35 * size + (1.6 * p.c + 1.8 * p.a * p.b) * age;
        put(far * Math.cos(angle), y, far * Math.sin(angle), size, 0.95 * smoothstep(0, 0.25, age), 0.95 * Math.exp(-2.6 * age) * (1 - p.a * 0.6), p.picture, p.turn + 0.05 * p.side * age,
          smoothstep(-1, 1, 0.55 * Math.cos(angle) * Math.min(1, far / 45) + 0.9 * Math.min(1, y / 26) - 0.45 + 0.5 * (p.c - 0.5)));
      } else {
        // Left behind along the climb, more of it lately.
        const reach = Math.min(s, 45);
        const age = reach * p.share ** 1.8 + 0.12;
        const born = Math.min(s - age, ASCENT.boostersOut + 1);
        if (born < 0) continue;
        const old = s - born;
        const foot = rocketFootAt(born);
        const drop = 34 + 26 * p.a; // where the flame turns to smoke, below the nozzles
        const height = foot.y / 1000;
        const thin = Math.exp(-height / 26);
        const size = (3.4 + 3.2 * p.c + 5.2 * Math.sqrt(old)) * (1 + height / 9);
        const drift = 1.2 * old;
        const x = foot.x - drop * Math.sin(foot.lean) + (p.b - 0.5) * size * 0.9 + drift * 0.3;
        const y = foot.y - drop * Math.cos(foot.lean);
        if (y < 0.3 * size && s < 20) continue;
        put(x, y, (p.c - 0.5) * size * 0.9 + p.side * 1.6, size, 0.85 * thin * smoothstep(0, 0.2, old), Math.exp(-3.2 * old) * thin, p.picture, p.turn + 0.1 * p.side * old, smoothstep(-0.5, 0.5, p.b - 0.5 + 0.3 * (p.a - 0.5)));
      }
    }
  }

  function pose(s) {
    const foot = rocketFootAt(s);
    const { boosters: burn, core } = burning(s);
    // The model hangs from its middle.
    rocket.position.set(foot.x + ROCKET_HALF_M * Math.sin(foot.lean), foot.y + ROCKET_HALF_M * Math.cos(foot.lean), 0);
    rocket.rotation.set(0, 0, -foot.lean);
    const height = foot.y / 1000;
    const wide = 1 + Math.min(4.5, height / 9);
    const fall = boosterFall(s);
    for (const { hung, flame, side } of boosters) {
      hung.position.set(0, -ROCKET_HALF_M + BOOSTER_HALF_M - fall.back, side * (BOOSTER_OUT_M + fall.out));
      hung.rotation.set(side * fall.tumble, -Math.PI / 2, 0);
      flame.set({ reach: 62 * (0.6 + 0.4 * burn), halfWidth: 4.2 * wide, spread: 0.34 / Math.sqrt(wide), strength: burn, seconds: s });
    }
    for (const flame of coreFlames) flame.set({ reach: 26 + 14 * core, halfWidth: 11, spread: 0.07, strength: 0.5 * core, seconds: s });
  }

  stage.play({
    startJd: VOYAGER_1_LIFTOFF_JD, pose, root: rocket, radius: 27, materials: [...rocketModel.mesh.material, ...boosterModel.mesh.material], writeSmoke, offGround: 20,
  });
  return stage;
}
